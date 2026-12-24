// Lee de Stellar todos los movimientos del USDC, de todas las cuentas, una
// sola vez. Lo usa el lector único (scripts/lector.ts): así nadie consulta la
// red por cada usuario, por más usuarios que haya.
import "server-only";
import { rpc, scValToNative, xdr as X } from "@stellar/stellar-sdk";
import { USDC_CONTRACT_ID, conReintentos, rpcServer } from "@/lib/cadena/stellar";

export type EventoUsdc = {
  /** Identificador del evento en la red; su orden es el orden en que ocurrió. */
  id: string;
  /** Null cuando el emisor crea el USDC (mint). */
  de: string | null;
  para: string;
  stroops: bigint;
  txHash: string;
  fecha: string;
  ledger: number;
};

/** Interpreta un evento del contrato del USDC; null si no mueve dinero entre cuentas. */
export function interpretarEvento(e: {
  id: string;
  topics: unknown[];
  valor: unknown;
  txHash: string;
  fecha: string;
  ledger: number;
}): EventoUsdc | null {
  const [nombre, a, b] = e.topics.map(String);
  // Con memo o destino multiplexado, el monto viene dentro de un mapa.
  const v = e.valor as bigint | { amount: bigint };
  const stroops = typeof v === "object" && v !== null ? BigInt(v.amount) : BigInt(v);
  if (stroops <= 0n) return null;
  const base = { id: e.id, stroops, txHash: e.txHash, fecha: e.fecha, ledger: e.ledger };
  if (nombre === "mint" && a) return { ...base, de: null, para: a };
  if (nombre === "transfer" && a && b && a !== b) return { ...base, de: a, para: b };
  return null;
}

/** Ledger que lleva un cursor de getEvents (en sus 32 bits altos). */
export const ledgerDelCursor = (cursor: string) => Number(BigInt(cursor.split("-")[0]) >> 32n);

const tema = (s: string) => X.ScVal.scvSymbol(s).toXDR("base64");
/** El RPC revisa hasta 10.000 ledgers por pedido. */
const POR_PEDIDO = 200;

/**
 * Lee desde el cursor (o desde lo más antiguo que guarda el RPC) hasta
 * `maxPaginas` páginas. `alDia` indica que se llegó al último ledger de la red.
 */
export async function leerEventosUsdc(
  cursorPrevio: string | null,
  { maxPaginas = 10 }: { maxPaginas?: number } = {},
): Promise<{ eventos: EventoUsdc[]; cursor: string | null; hasta: number; alDia: boolean }> {
  if (!USDC_CONTRACT_ID) throw new Error("Falta NEXT_PUBLIC_USDC_CONTRACT_ID");
  const server = rpcServer();
  const filters: rpc.Api.EventFilter[] = [
    { type: "contract", contractIds: [USDC_CONTRACT_ID], topics: [[tema("transfer"), "**"], [tema("mint"), "**"]] },
  ];

  const eventos: EventoUsdc[] = [];
  let cursor = cursorPrevio;
  let hasta = 0;
  let alDia = false;
  for (let i = 0; i < maxPaginas; i++) {
    let r: rpc.Api.GetEventsResponse;
    try {
      const inicio = cursor ? { cursor } : { startLedger: (await conReintentos(() => server.getHealth())).oldestLedger + 10 };
      r = await conReintentos(() => server.getEvents({ ...inicio, filters, limit: POR_PEDIDO } as rpc.Api.GetEventsRequest));
    } catch (e) {
      // El cursor quedó fuera de lo que guarda el RPC (el lector estuvo
      // detenido días): se sigue desde lo más antiguo y la importación por
      // cuenta completa lo que falte.
      if (cursor && /ledger range|cursor|startLedger/i.test(String((e as Error).message))) {
        console.warn("[lector] el cursor venció; se retoma desde lo más antiguo que guarda el RPC");
        cursor = null;
        continue;
      }
      throw e;
    }
    for (const e of r.events) {
      const ev = interpretarEvento({
        id: e.id,
        topics: e.topic.map((t) => scValToNative(t)),
        valor: scValToNative(e.value),
        txHash: e.txHash,
        fecha: e.ledgerClosedAt,
        ledger: e.ledger,
      });
      if (ev) eventos.push(ev);
    }
    hasta = r.latestLedger;
    const avanzo = r.cursor !== cursor;
    cursor = r.cursor;
    alDia = r.events.length < POR_PEDIDO && ledgerDelCursor(cursor) >= r.latestLedger;
    if (!avanzo || alDia) break;
  }
  return { eventos, cursor, hasta, alDia };
}
