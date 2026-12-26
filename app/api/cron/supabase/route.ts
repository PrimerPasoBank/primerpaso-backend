import { supabaseAdmin } from "@/lib/supabase/admin";
import { cronAutorizado } from "@/lib/seguridad/cron";

export async function GET(request: Request) {
  if (!cronAutorizado(request)) return Response.json({ error: "No autorizado" }, { status: 401 });

  try {
    const { error } = await supabaseAdmin()
      .from("indexer_state")
      .select("contract_id")
      .limit(1)
      .abortSignal(AbortSignal.timeout(10_000));
    if (error) throw error;
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("[cron/supabase] Falló la consulta de disponibilidad");
    return Response.json({ ok: false }, { status: 503 });
  }
}
