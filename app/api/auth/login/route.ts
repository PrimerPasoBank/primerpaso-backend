// Ingreso con email y contraseña.
import { supabaseServidor } from "@/lib/supabase/server";
import { errorJson } from "@/lib/seguridad/auth";
import { loginSchema } from "@/lib/seguridad/validation";
import { verificarCaptcha } from "@/lib/seguridad/turnstile";
import { ipDe } from "@/lib/seguridad/peticion";
import { limitarAuth } from "@/lib/seguridad/limite";
import { auditarIngresoStaff, manejar } from "@/lib/comun/api";
import { respuestaDeIngreso } from "@/lib/seguridad/cliente-http";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

export const POST = manejar(async (req: Request) => {
  const body = (await leerJson(req, null)) as Record<string, unknown> | null;
  const limite = await limitarAuth(req, "login", body?.email);
  if (limite) return limite;
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) return errorJson(mensajeDeValidacion(parsed.error), 400);
  const captcha = await verificarCaptcha(body?.captchaToken, ipDe(req));
  if (captcha) return errorJson(captcha, 400);

  const supabase = await supabaseServidor();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (/banned/i.test(error.message)) {
      return errorJson("Tu cuenta está desactivada. Habla con un administrador de PrimerPaso.", 403);
    }
    if (/not confirmed/i.test(error.message)) {
      return errorJson("Todavía no confirmaste tu correo. Entra con un código y queda confirmado", 403);
    }
    return errorJson("El correo o la contraseña no coinciden. Si no la recuerdas, entra con un código", 401);
  }
  await auditarIngresoStaff(data.user.id, "password", ipDe(req));
  return respuestaDeIngreso(req, data.session);
});
