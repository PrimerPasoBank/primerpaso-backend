// De todos los movimientos del USDC en la red, los que son de nuestras
// cuentas: uno de salida para quien envía y uno de entrada para quien recibe.
// Función pura: no lee la red ni la base.
import type { EventoUsdc } from "@/lib/cadena/lector";

export type FilaMovimiento = {
  event_id: string;
  address: string;
  profile_id: string;
  direction: "in" | "out";
  counterparty: string | null;
  amount_stroops: number;
  tx_hash: string;
  occurred_at: string;
};

/** `cuentas`: dirección → id del perfil, solo de nuestras cuentas. */
export function asignarMovimientos(eventos: EventoUsdc[], cuentas: ReadonlyMap<string, string>): FilaMovimiento[] {
  const filas: FilaMovimiento[] = [];
  for (const e of eventos) {
    const comun = {
      event_id: e.id,
      // Exacto: un monto de USDC en stroops queda muy por debajo de 2^53.
      amount_stroops: Number(e.stroops),
      tx_hash: e.txHash,
      occurred_at: e.fecha,
    };
    const emisor = e.de ? cuentas.get(e.de) : undefined;
    if (e.de && emisor) filas.push({ ...comun, address: e.de, profile_id: emisor, direction: "out", counterparty: e.para });
    const receptor = cuentas.get(e.para);
    if (receptor) filas.push({ ...comun, address: e.para, profile_id: receptor, direction: "in", counterparty: e.de });
  }
  return filas;
}
