// Cron del indexador. Protegido con CRON_SECRET:
//   Authorization: Bearer <CRON_SECRET>
// (Vercel Cron envía ese header automáticamente si CRON_SECRET está definido.)
import { sincronizar } from "@/lib/cadena/indexer";
import { importarTodas } from "@/lib/pagos/movimientos";
import { renovarPrestamos, renovarHistoriales } from "@/lib/cadena/renovacion";
import { cronAutorizado } from "@/lib/seguridad/cron";

async function correr(req: Request) {
  if (!cronAutorizado(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  try {
    const r = await sincronizar();
    if (r.ocupado) return Response.json({ ok: true, ...r }, { status: 202 });
    const vida = await renovarPrestamos();
    const historiales = await renovarHistoriales();
    const movimientos = await importarTodas();
    const ok = movimientos.errores === 0 && r.pendientes === 0 && !vida.archivados.length && !vida.errores.length && !historiales.archivados.length && !historiales.errores.length;
    if (!ok) console.error("[cron/indexer] Requiere atención", { ...r, vida, historiales, movimientos });
    return Response.json({ ok, ...r, vida, historiales, movimientos }, { status: ok ? 200 : 503 });
  } catch (e) {
    console.error("[cron/indexer]", e);
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}

export const GET = correr;
export const POST = correr;
