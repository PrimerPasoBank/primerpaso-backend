import { ErrorApi, manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";
import { pideTokens, respuestaDeIngreso } from "@/lib/seguridad/cliente-http";
import { supabaseMovil } from "@/lib/supabase/server";

// El proxy del backend refresca la cookie antes de que Next renderice la web.
export const GET = manejar(async () => {
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});

export const POST = manejar(async (req: Request) => {
  if (!pideTokens(req)) throw new ErrorApi("Esta ruta es para la app móvil", 403);
  const body = (await leerJson(req)) as { refresh_token?: unknown } | null;
  if (typeof body?.refresh_token !== "string" || !body.refresh_token) {
    throw new ErrorApi("La sesión venció. Vuelve a ingresar", 401);
  }
  const { data, error } = await supabaseMovil().auth.refreshSession({ refresh_token: body.refresh_token });
  if (error && (!error.status || error.status >= 500)) {
    throw new ErrorApi("No pudimos renovar tu sesión. Intenta de nuevo", 503);
  }
  if (error?.status === 429) throw new ErrorApi("Espera un momento antes de volver a intentar", 429);
  if (error || !data.session) throw new ErrorApi("La sesión venció. Vuelve a ingresar", 401);
  return respuestaDeIngreso(req, data.session);
});
