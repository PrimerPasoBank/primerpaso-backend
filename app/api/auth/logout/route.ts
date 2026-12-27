import { supabaseServidor } from "@/lib/supabase/server";
import { ErrorApi, manejar } from "@/lib/comun/api";
import { pideTokens, tokenBearer } from "@/lib/seguridad/cliente-http";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const POST = manejar(async (req: Request) => {
  if (pideTokens(req)) {
    const token = tokenBearer(req.headers.get("authorization"));
    if (!token) throw new ErrorApi("La sesión venció. Vuelve a ingresar", 401);
    const { error } = await supabaseAdmin().auth.admin.signOut(token, "local");
    if (error) throw new ErrorApi("No pudimos cerrar tu sesión. Intenta de nuevo", 503);
    return Response.json({ ok: true });
  }
  const supabase = await supabaseServidor();
  const local = new URL(req.url).searchParams.get("scope") === "local";
  await supabase.auth.signOut(local ? { scope: "local" } : undefined);
  return Response.json({ ok: true });
});
