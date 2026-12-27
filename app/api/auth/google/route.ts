import { ErrorApi, manejar } from "@/lib/comun/api";
import { exigirOrigenWeb } from "@/lib/seguridad/cliente-http";
import { supabaseServidor } from "@/lib/supabase/server";

export const POST = manejar(async (req: Request) => {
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
