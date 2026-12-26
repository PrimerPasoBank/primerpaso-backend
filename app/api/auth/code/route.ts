// Ingreso sin contraseña: envía un código de 6 dígitos al email.
// Se verifica con POST /api/auth/verify-email.
import { supabaseServidor } from "@/lib/supabase/server";
import { errorJson } from "@/lib/seguridad/auth";
import { pedirCodigoSchema } from "@/lib/seguridad/validation";
import { verificarCaptcha } from "@/lib/seguridad/turnstile";
import { ipDe } from "@/lib/seguridad/peticion";
import { limitarAuth } from "@/lib/seguridad/limite";
import { manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";

export const POST = manejar(async (req: Request) => {
  const body = (await leerJson(req, null)) as Record<string, unknown> | null;
  const limite = await limitarAuth(req, "code", body?.email);
  if (limite) return limite;
  const parsed = pedirCodigoSchema.safeParse(body);
  if (!parsed.success) return errorJson("Email inválido", 400);
  const captcha = await verificarCaptcha(body?.captchaToken, ipDe(req));
  if (captcha) return errorJson(captcha, 400);

  const supabase = await supabaseServidor();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: { shouldCreateUser: false },
  });
  if (error) {
    if (/rate limit/i.test(error.message)) {
      return errorJson("Se enviaron demasiados emails. Espera unos minutos.", 429);
    }
    return errorJson("No encontramos una cuenta con ese email.", 404);
  }
  return Response.json({ ok: true });
});
