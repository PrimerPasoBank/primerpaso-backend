import { supabaseServidor } from "@/lib/supabase/server";
import { manejar } from "@/lib/comun/api";

export const POST = manejar(async (req: Request) => {
  const supabase = await supabaseServidor();
  const local = new URL(req.url).searchParams.get("scope") === "local";
  await supabase.auth.signOut(local ? { scope: "local" } : undefined);
  return Response.json({ ok: true });
});
