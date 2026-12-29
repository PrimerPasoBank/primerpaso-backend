// Detalle de un movimiento: lo de la lista y además el código para soporte,
// quién fue la otra parte y la transacción en la red. Solo de la persona:
// uno ajeno responde igual que uno que no existe.
import "server-only";
import { ErrorApi, linkTx } from "@/lib/comun/api";
import { cortarDir } from "@/lib/comun/format";
import { medir } from "@/lib/comun/tiempos";
import { contextoDe, tipoDe, titulo, type Movimiento } from "@/lib/pagos/describir";
import { codigoDe } from "@/lib/pagos/recibo";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Database } from "@/lib/database.types";

type Fila = Database["public"]["Functions"]["movimiento_detalle"]["Returns"][number];

export type DetalleMovimiento = Movimiento & {
  /** "PP-1A2B3C4D": el del recibo si fue un envío; si no, el de la transacción. */
  codigo: string;
  /** La otra parte: una persona de PrimerPaso o una cuenta de afuera. */
  contraparte: { nombre: string; handle: string | null } | { cuenta: string } | null;
  /** El recibo del envío, si lo hay (GET /api/pagos/{envioId}/recibo). */
  envioId: string | null;
  hash: string;
};

export const NO_ESTA = "Este movimiento no existe o no es tuyo";

export function armarDetalle(f: Fila): DetalleMovimiento {
  const c = contextoDe([f]);
  return {
    id: f.event_id,
    tipo: tipoDe(f, c),
    ...titulo(f, c),
    stroops: `${f.direction === "out" ? "-" : ""}${f.amount_stroops}`,
    fecha: f.occurred_at,
    link: linkTx(f.tx_hash),
    codigo: codigoDe(f.envio_id ?? f.tx_hash),
    contraparte: f.hay_envio
      ? { nombre: f.envio_nombre ?? "Otra persona", handle: f.envio_handle }
      : f.counterparty
        ? { cuenta: cortarDir(f.counterparty) }
        : null,
    envioId: f.envio_id,
    hash: f.tx_hash,
  };
}

export async function detalleDeMovimiento(perfilId: string, id: string): Promise<DetalleMovimiento> {
  const { data, error } = await medir("base", async () => supabaseAdmin().rpc("movimiento_detalle", { p_perfil: perfilId, p_evento: id }));
  if (error) throw new ErrorApi("No pudimos cargar este movimiento. Intenta de nuevo", 503);
  if (!data?.[0]) throw new ErrorApi(NO_ESTA, 404);
  return armarDetalle(data[0]);
}
