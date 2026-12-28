import { ErrorApi, manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";
import { exigirOrigenWeb } from "@/lib/seguridad/cliente-http";
import { supabaseServidor } from "@/lib/supabase/server";

export const POST = manejar(async (req: Request) => {
  exigirOrigenWeb(req);
  const body = (await leerJson(req, null)) as Record<string, unknown> | null;
  const { access_token, refresh_token } = body ?? {};
  const enlaceInvalido = () => new ErrorApi("El enlace no es válido o ya venció.", 400);
  if (typeof access_token !== "string" || !access_token || typeof refresh_token !== "string" || !refresh_token) {
    throw enlaceInvalido();
  }

  const supabase = await supabaseServidor();
  const { error } = await supabase.auth.setSession({ access_token, refresh_token });
  if (error) throw enlaceInvalido();
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
