// Verifica el código de 6 dígitos enviado por email y abre la sesión.
// También sirve para reenviar el código ({ email, resend: true }).
import { respuestaDeIngreso } from "@/lib/seguridad/cliente-http";
import { supabaseServidor } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { errorJson } from "@/lib/seguridad/auth";
import { limitarAuth } from "@/lib/seguridad/limite";
import { auditarIngresoStaff, manejar } from "@/lib/comun/api";
import { ipDe } from "@/lib/seguridad/peticion";
import { pedirCodigoSchema, verificarCodigoSchema } from "@/lib/seguridad/validation";
import { leerJson } from "@/lib/comun/cuerpo";

export const POST = manejar(async (req: Request) => {
  const body = (await leerJson(req)) as Record<string, unknown> | null;
  // Frena también el adivinar códigos de 6 dígitos.
  const limite = await limitarAuth(req, "verify-email", body?.email);
  if (limite) return limite;
  const supabase = await supabaseServidor();

  if (body?.resend) {
    const p = pedirCodigoSchema.safeParse(body);
    if (!p.success) return errorJson("Revisa tu correo: debe verse como nombre@ejemplo.com", 400);
    const { error } = await supabase.auth.resend({ type: "signup", email: p.data.email });
    if (error) {
      console.error("[verify-email]", error);
      return errorJson("No pudimos reenviar el código. Espera un minuto e intenta de nuevo", 400);
    }
    return Response.json({ ok: true });
  }

  const parsed = verificarCodigoSchema.safeParse(body);
  if (!parsed.success) return errorJson("El código tiene 6 números. Revisa el último correo que te enviamos", 400);

  const { data, error } = await supabase.auth.verifyOtp({
    email: parsed.data.email,
    token: parsed.data.code,
    type: "email",
  });
  if (error || !data.user) return errorJson("Ese código no sirve o ya venció. Pide uno nuevo y usa el último que llegue", 400);

  // Asegura el perfil (si no lo creó un trigger de la base).
  const fullName = (data.user.user_metadata?.full_name as string | undefined) ?? null;
  const db = supabaseAdmin();
  const { data: perfil } = await db.from("profiles").select("id").eq("id", data.user.id).maybeSingle();
  if (!perfil) {
    await db.from("profiles").insert({ id: data.user.id, full_name: fullName });
  } else if (fullName) {
    await db.from("profiles").update({ full_name: fullName }).eq("id", data.user.id).is("full_name", null);
  }
  await auditarIngresoStaff(data.user.id, "codigo", ipDe(req));
  return respuestaDeIngreso(req, data.session);
});
