import { ErrorApi, manejar, MENSAJE_SIN_SESION } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";
import { getSessionUser, revisarSesionStaff } from "@/lib/seguridad/auth";
import { exigirOrigenWeb } from "@/lib/seguridad/cliente-http";
import { supabaseServidor } from "@/lib/supabase/server";

async function mfaDelStaff(req: Request) {
  exigirOrigenWeb(req);
  const user = await getSessionUser();
  if (!user) throw new ErrorApi(MENSAJE_SIN_SESION, 401);
  if (!user.esStaff) throw new ErrorApi("Esta operación es para el equipo.", 403);
  const revision = revisarSesionStaff(user);
  if (!revision.ok && revision.codigo !== "MFA_REQUERIDO") {
    throw new ErrorApi(revision.mensaje, 401, revision.codigo);
  }
  return (await supabaseServidor()).auth.mfa;
}

const SIN_CACHE = { "Cache-Control": "no-store" };

export const POST = manejar(async (req: Request) => {
  const mfa = await mfaDelStaff(req);
  const { data, error } = await mfa.listFactors();
  if (error) throw new ErrorApi("No se pudo leer tu MFA. Vuelve a ingresar.", 502);
  const verificado = data.totp.find((factor) => factor.status === "verified");
  if (verificado) {
    return Response.json({ fase: "verificar", factorId: verificado.id }, { headers: SIN_CACHE });
  }

  // Limpia inscripciones incompletas antes de generar un QR nuevo.
  for (const factor of data.all.filter((f) => f.factor_type === "totp" && f.status === "unverified")) {
    await mfa.unenroll({ factorId: factor.id });
  }
  const friendlyName = "PrimerPaso " + new Date().toISOString().slice(0, 16);
  const nuevo = await mfa.enroll({ factorType: "totp", friendlyName });
  if (nuevo.error) throw new ErrorApi("No se pudo iniciar el MFA. Revisa que TOTP esté habilitado.", 502);
  const { id, totp } = nuevo.data;
  return Response.json({ fase: "inscribir", factorId: id, qr: totp.qr_code, secreto: totp.secret }, { headers: SIN_CACHE });
});

export const PUT = manejar(async (req: Request) => {
  const mfa = await mfaDelStaff(req);
  const body = (await leerJson(req, null)) as Record<string, unknown> | null;
  const { factorId, codigo } = body ?? {};
  if (typeof factorId !== "string" || !factorId || typeof codigo !== "string" || !/^\d{6}$/.test(codigo)) {
    throw new ErrorApi("Ingresa el código de 6 dígitos.", 400);
  }
  const { error } = await mfa.challengeAndVerify({ factorId, code: codigo });
  if (error) throw new ErrorApi("Código incorrecto o vencido. Usa el código actual de tu app.", 400);
  return Response.json({ ok: true }, { headers: SIN_CACHE });
});
