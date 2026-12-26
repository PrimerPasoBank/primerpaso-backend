// Estado de la operación para el equipo: el lector de la red y los envíos que
// siguen sin resolverse.
import "server-only";
import { ErrorApi } from "@/lib/comun/api";
import { rpcServer } from "@/lib/cadena/stellar";
import { supabaseLectura } from "@/lib/supabase/lectura";
import { saludDelLector, type SaludLector } from "@/lib/modulos/admin/dominio/lector";

export type EstadoOperacion = {
  lector: SaludLector & { ledger: number | null; ultimoLedgerRed: number | null; actualizado: string | null };
  envios: { pendientes: number; vencidosSinResolver: number };
};

const sinBase = () => new ErrorApi("No pudimos leer el estado de la operación. Intenta de nuevo", 503);

export async function estadoOperacion(ahora = new Date()): Promise<EstadoOperacion> {
  const db = supabaseLectura();
  const [cursor, pendientes, vencidos, red] = await Promise.all([
    db.from("chain_cursors").select("ledger, updated_at").eq("name", "usdc").maybeSingle(),
    db.from("transfers").select("id", { count: "exact", head: true }).eq("status", "pending"),
    db.from("transfers").select("id", { count: "exact", head: true }).eq("status", "pending").lt("expires_at", ahora.toISOString()),
    // Sin red igual se muestra el resto.
    rpcServer()
      .getLatestLedger()
      .then((l) => l.sequence)
      .catch(() => null),
  ]);
  if (cursor.error || pendientes.error || vencidos.error) throw sinBase();
  const ledger = cursor.data?.ledger ?? null;
  const actualizado = cursor.data?.updated_at ?? null;
  return {
    lector: { ...saludDelLector({ ledgerLector: ledger, actualizado, ultimoLedgerRed: red, ahora }), ledger, ultimoLedgerRed: red, actualizado },
    envios: { pendientes: pendientes.count ?? 0, vencidosSinResolver: vencidos.count ?? 0 },
  };
}
