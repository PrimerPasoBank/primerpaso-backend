// Vuelta de Google (OAuth con PKCE: ?code=) y de los enlaces de email de
// Supabase (?token_hash=&type=). Si la sesión viene en el #hash (invitación
// de un operador), /auth/confirmar envía el fragmento al backend.
// Abre la sesión y manda a la web: el equipo al panel, los clientes a la app
// o al registro si les falta un paso. FRONTEND_URL es la dirección de la web
// (vacía = este mismo servidor).
import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServidor } from "@/lib/supabase/server";
import { getSessionUser, pasoPendiente } from "@/lib/seguridad/auth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const ir = (ruta: string) => NextResponse.redirect(new URL(ruta, process.env.FRONTEND_URL || url.origin));
  const supabase = await supabaseServidor();

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  // El navegador conserva el #hash al seguir esta redirección.
  if (!code && !tokenHash) return ir("/auth/confirmar");
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error("enlace incompleto") };
  if (error) return ir("/ingresar?error=enlace");

  const user = await getSessionUser();
  if (!user) return ir("/ingresar?error=enlace");

  // Google es solo para estudiantes y garantes: el staff entra con contraseña o código.
  if (code && user.esStaff) {
    await supabase.auth.signOut();
    return ir("/ingresar?error=staff_google");
  }
  if (user.esStaff) return ir("/panel");
  return ir(pasoPendiente(user) ? "/registro" : "/app");
}
