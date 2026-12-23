// Lee de Stellar los movimientos de USDC de una cuenta, vengan o no de la app.
import "server-only";
import { rpc, scValToNative, xdr as X } from "@stellar/stellar-sdk";
import { arg } from "@/lib/cadena/soroban";
import { USDC_CONTRACT_ID, conReintentos, rpcServer } from "@/lib/cadena/stellar";

export type MovimientoRed = {
  eventId: string;
  sentido: "in" | "out";
  contraparte: string | null;
  stroops: bigint;
  txHash: string;
  fecha: string;
};

const tema = (v: X.ScVal) => v.toXDR("base64");
/** El RPC revisa 10.000 ledgers por pedido; con esto alcanza para una semana. */
const MAX_PAGINAS = 16;

/** Interpreta un evento del USDC para esta cuenta; null si no mueve su saldo. */
export function interpretar(
  e: { id: string; topics: unknown[]; valor: unknown; txHash: string; fecha: string },
  address: string,
): MovimientoRed | null {
  const [nombre, a, b] = e.topics.map(String);
  // Con memo o destino multiplexado, el monto viene dentro de un mapa.
  const v = e.valor as bigint | { amount: bigint };
  const stroops = typeof v === "object" && v !== null ? BigInt(v.amount) : BigInt(v);
  const base = { eventId: e.id, stroops, txHash: e.txHash, fecha: e.fecha };
  if (stroops <= 0n) return null;
  if (nombre === "mint" && a === address) return { ...base, sentido: "in", contraparte: null };
  if (nombre !== "transfer" || a === b) return null;
  if (a === address) return { ...base, sentido: "out", contraparte: b };
  return b === address ? { ...base, sentido: "in", contraparte: a } : null;
}

/** Movimientos desde el cursor (o desde lo más antiguo que guarda el RPC). */
export async function leerMovimientos(address: string, cursorPrevio: string | null) {
  const server = rpcServer();
  const yo = tema(arg.address(address));
  const [transfer, mint] = ["transfer", "mint"].map((s) => tema(X.ScVal.scvSymbol(s)));
  const filters: rpc.Api.EventFilter[] = [
    { type: "contract", contractIds: [USDC_CONTRACT_ID], topics: [[transfer, yo, "**"], [transfer, "*", yo, "**"], [mint, yo, "**"]] },
  ];

  const movimientos: MovimientoRed[] = [];
  let cursor = cursorPrevio;
  /** Último ledger que tenía el nodo que respondió. */
  let hasta = 0;
  for (let i = 0; i < MAX_PAGINAS; i++) {
    let r: rpc.Api.GetEventsResponse;
    try {
      const inicio = cursor ? { cursor } : { startLedger: (await conReintentos(() => server.getHealth())).oldestLedger + 10 };
      r = await conReintentos(() => server.getEvents({ ...inicio, filters, limit: 200 } as rpc.Api.GetEventsRequest));
    } catch (e) {
      // El cursor quedó fuera de lo que guarda el RPC: se sigue desde lo más antiguo.
      if (cursor && /ledger range|cursor|startLedger/i.test(String((e as Error).message))) {
        cursor = null;
        continue;
      }
      throw e;
    }
    for (const e of r.events) {
      const m = interpretar(
        { id: e.id, topics: e.topic.map((t) => scValToNative(t)), valor: scValToNative(e.value), txHash: e.txHash, fecha: e.ledgerClosedAt },
        address,
      );
      if (m) movimientos.push(m);
    }
    hasta = r.latestLedger;
    const avanzo = r.cursor !== cursor;
    cursor = r.cursor;
    // El cursor lleva el ledger en los 32 bits altos: al llegar al último, no hay más.
    const leido = Number(BigInt(cursor.split("-")[0]) >> 32n);
    if (!avanzo || (r.events.length < 200 && leido >= r.latestLedger)) break;
  }
  return { movimientos, cursor, hasta };
}
