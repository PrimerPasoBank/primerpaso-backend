// Cron diario de limpieza: borra por lotes lo que ya no sirve (ver la
// migración 0024). Repite mientras alguna tabla llene el lote, con un tope
// de vueltas para no pasarse del tiempo de la función.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { cronAutorizado } from "@/lib/seguridad/cron";

const LOTE = 5000;
const VUELTAS = 10;

type Borrados = Record<string, number>;

export async function GET(req: Request) {
  if (!cronAutorizado(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const total: Borrados = {};
  try {
    for (let vuelta = 0; vuelta < VUELTAS; vuelta++) {
      const { data, error } = await supabaseAdmin().rpc("limpiar_datos_viejos", { p_lote: LOTE });
      if (error) throw new Error(error.message);
      const borrados = (data ?? {}) as Borrados;
      for (const [tabla, n] of Object.entries(borrados)) total[tabla] = (total[tabla] ?? 0) + n;
      if (!Object.values(borrados).some((n) => n >= LOTE)) break;
    }
    return Response.json({ ok: true, borrados: total }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[cron/limpieza]", (e as Error).message);
    return Response.json({ ok: false, borrados: total }, { status: 503 });
  }
}
