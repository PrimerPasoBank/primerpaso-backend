import { supabaseServidor } from "@/lib/supabase/server";
import { manejar } from "@/lib/comun/api";

export const POST = manejar(async () => {
  const supabase = await supabaseServidor();
  await supabase.auth.signOut();
  return Response.json({ ok: true });
});
