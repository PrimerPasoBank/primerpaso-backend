import { ErrorApi, manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";
import { exigirOrigenWeb, pideTokens, respuestaDeIngreso } from "@/lib/seguridad/cliente-http";
import { limitarAuth } from "@/lib/seguridad/limite";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseMovil, supabaseServidor } from "@/lib/supabase/server";

export const POST = manejar(async (req: Request) => {
  if (pideTokens(req)) {
    const limite = await limitarAuth(req, "google");
    if (limite) return limite;
    const body = (await leerJson(req)) as { id_token?: unknown } | null;
    if (typeof body?.id_token !== "string" || !body.id_token) {
      throw new ErrorApi("Vuelve a elegir tu cuenta de Google", 400);
    }
    const supabase = supabaseMovil();
    const { data, error } = await supabase.auth.signInWithIdToken({ provider: "google", token: body.id_token });
    if (error || !data.session || !data.user) {
      throw new ErrorApi("No se pudo ingresar con Google. Intenta de nuevo", 401);
    }
    const { data: perfil, error: errorPerfil } = await supabaseAdmin()
      .from("profiles").select("role").eq("id", data.user.id).maybeSingle();
    if (errorPerfil || perfil?.role === "operator" || perfil?.role === "admin") {
      await supabase.auth.signOut({ scope: "local" });
      if (errorPerfil) throw new ErrorApi("No pudimos leer tu cuenta. Intenta de nuevo", 503);
      throw new ErrorApi("El equipo ingresa con contraseña o código", 403);
    }
    return respuestaDeIngreso(req, data.session);
  }

  exigirOrigenWeb(req);
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: new URL("/auth/callback", req.url).href,
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) throw new ErrorApi("No se pudo abrir Google. Intenta de nuevo.", 502);
  return Response.json({ url: data.url }, { headers: { "Cache-Control": "no-store" } });
});
