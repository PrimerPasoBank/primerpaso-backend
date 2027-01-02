import { beforeEach, describe, expect, it, vi } from "vitest";
import { Keypair, nativeToScVal } from "@stellar/stellar-sdk";

type Fila = Record<string, unknown>;
const estado = vi.hoisted(() => ({
  tablas: {} as Record<string, Fila[]>, eventos: [] as unknown[], fallarCuotas: false, fallarEstado: false, candado: true,
  solicitudesRpc: [] as Record<string, unknown>[], estadoPrestamo: "Active",
}));

/** Doble de PostgREST con fallos entre escrituras, sin acceso a la base real. */
class Consulta implements PromiseLike<{ data: Fila[]; error: { message: string } | null; count?: number }> {
  filtros: ((f: Fila) => boolean)[] = [];
  accion = "select"; valores: Fila[] = []; conflicto = ""; ignorar = false; inicio = 0; fin = Infinity; limite = Infinity;
  constructor(readonly tabla: string) {}
  select() { return this; }
  eq(k: string, v: unknown) { this.filtros.push((f) => f[k] === v); return this; }
  in(k: string, v: unknown[]) { this.filtros.push((f) => v.includes(f[k])); return this; }
  is(k: string, v: unknown) { this.filtros.push((f) => (f[k] ?? null) === v); return this; }
  contains(k: string, v: { topics: string[] }) { this.filtros.push((f) => v.topics.every((t) => ((f[k] as { topics: string[] }).topics).includes(t))); return this; }
  order() { return this; }
  range(a: number, b: number) { this.inicio = a; this.fin = b; return this; }
  limit(n: number) { this.limite = n; return this; }
  insert(v: Fila | Fila[]) { this.accion = "insert"; this.valores = Array.isArray(v) ? v : [v]; return this; }
  update(v: Fila) { this.accion = "update"; this.valores = [v]; return this; }
  upsert(v: Fila | Fila[], opts: { onConflict: string; ignoreDuplicates?: boolean }) {
    this.accion = "upsert"; this.valores = Array.isArray(v) ? v : [v]; this.conflicto = opts.onConflict; this.ignorar = !!opts.ignoreDuplicates; return this;
  }
  ejecutar() {
    if (this.tabla === "installments" && this.accion === "upsert" && estado.fallarCuotas) {
      estado.fallarCuotas = false;
      return { data: [], error: { message: "interrupción al crear cuotas" } };
    }
    if (this.tabla === "indexer_state" && estado.fallarEstado) return { data: [], error: { message: "base no disponible" } };
    const tabla = estado.tablas[this.tabla] ??= [];
    let filas = tabla.filter((f) => this.filtros.every((p) => p(f)));
    if (this.accion === "update") filas.forEach((f) => Object.assign(f, this.valores[0]));
    if (this.accion === "insert" || this.accion === "upsert") {
      filas = [];
      for (const v of this.valores) {
        const existente = this.accion === "upsert" ? tabla.find((f) => this.conflicto.split(",").every((k) => f[k] === v[k])) : null;
        if (existente) { if (!this.ignorar) { Object.assign(existente, v); filas.push(existente); } }
        else { const fila = { id: `${this.tabla}-${tabla.length}`, ...v }; tabla.push(fila); filas.push(fila); }
      }
    }
    filas = filas.slice(this.inicio, Math.min(this.fin + 1, this.inicio + this.limite));
    return { data: filas, error: null, count: filas.length };
  }
  async maybeSingle() { const r = this.ejecutar(); return { ...r, data: r.data[0] ?? null }; }
  single() { return this.maybeSingle(); }
  then<A = { data: Fila[]; error: { message: string } | null; count?: number }, B = never>(ok?: ((v: { data: Fila[]; error: { message: string } | null; count?: number }) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve(this.ejecutar()).then(ok, fail);
  }
}
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ from: (tabla: string) => new Consulta(tabla), rpc: async () => ({ data: estado.candado, error: null }) }) }));
vi.mock("@/lib/cadena/stellar", () => ({ conReintentos: (fn: () => unknown) => fn(), rpcServer: () => ({
  getLatestLedger: async () => ({ sequence: 100 }),
  getEvents: async (req: Record<string, unknown>) => { estado.solicitudesRpc.push(req); return { events: estado.eventos, latestLedger: 100, cursor: "fin" }; },
}) }));
vi.mock("@/lib/cadena/soroban", () => ({
  LOAN_ID: "loan", HISTORY_ID: "history", aUsdc: (v: bigint) => Number(v) / 1e7,
  leerPrestamo: async () => ({
    id: 1n, position_id: 1n, borrower: "wallet", depositor: "wallet", principal: 1000000000n, origination_fee: 10000000n,
    collateral_initial: 1250000000n, collateral_released: 0n, principal_paid: 0n, interest_paid: 0n,
    installments: 2, installments_paid: 0, first_due_ts: 2000000000n, period_seconds: 2592000n, opened_at: 1900000000n,
    terms: { rate_bps: 800 }, status: estado.estadoPrestamo,
  }),
}));
import { sincronizar } from "./indexer";

function evento(tipo = "loan_opened") {
  return { id: "0000000000000000010-0000000000", contractId: { toString: () => "loan" }, type: "contract", ledger: 10,
    ledgerClosedAt: "2026-01-01T00:00:00Z", transactionIndex: 1, inSuccessfulContractCall: true, txHash: "tx-open",
    topic: [nativeToScVal(tipo, { type: "symbol" }), nativeToScVal(1n, { type: "u64" })],
    value: nativeToScVal({ position_id: 1n, disbursed: 990000000n, origination_fee: 10000000n }),
  };
}

function eventoConDatos(tipo: string, txHash: string, indice: number, topics: unknown[], datos: Fila) {
  return {
    id: `10-${indice}`,
    contractId: { toString: () => "loan" },
    type: "contract",
    ledger: 10,
    ledgerClosedAt: "2026-01-01T00:00:00Z",
    transactionIndex: 1,
    inSuccessfulContractCall: true,
    txHash,
    topic: [nativeToScVal(tipo, { type: "symbol" }), ...topics.map((v) => nativeToScVal(v as never))],
    value: nativeToScVal(datos as never),
  };
}
beforeEach(() => {
  estado.tablas = { wallets: [{ address: "wallet", profile_id: "student" }],
    loan_applications: [{ id: "application", status: "approved" }],
    prepared_transactions: [{ tx_hash: "tx-open", entity_id: "application", method: "open_loan" }],
  };
  estado.eventos = [evento()]; estado.fallarCuotas = false; estado.fallarEstado = false; estado.candado = true; estado.solicitudesRpc = []; estado.estadoPrestamo = "Active";
});
describe("indexador con RPC y base simulados", () => {
  it("completa escrituras interrumpidas sin duplicar el préstamo ni ingresos", async () => {
    estado.fallarCuotas = true;
    expect((await sincronizar()).pendientes).toBe(1);
    expect(estado.tablas.loans).toHaveLength(1);
    expect((await sincronizar()).pendientes).toBe(0);
    expect(estado.tablas.loans).toHaveLength(1);
    expect(estado.tablas.installments).toHaveLength(2);
    expect(estado.tablas.loan_applications[0].status).toBe("opened");
    expect(estado.tablas.platform_revenue).toHaveLength(1);
    await sincronizar();
    expect(estado.tablas.platform_revenue).toHaveLength(1);
  });
  it("retoma un cursor persistido en vez de empezar en un ledger posterior", async () => {
    estado.tablas.indexer_state = [{ contract_id: "loan", last_ledger: 9, last_cursor: "pagina-50" }, { contract_id: "history", last_ledger: 9, last_cursor: "pagina-50" }];
    await sincronizar();
    expect(estado.solicitudesRpc[0].cursor).toBe("pagina-50");
    expect(estado.solicitudesRpc[0].startLedger).toBeUndefined();
  });
  it("indexa los eventos aunque la red ya no envíe inSuccessfulContractCall", async () => {
    const sinCampo = evento();
    Reflect.deleteProperty(sinCampo, "inSuccessfulContractCall");
    estado.eventos = [sinCampo];
    await sincronizar();
    expect(estado.tablas.loans).toHaveLength(1);
  });
  it("no trabaja cuando otro proceso tiene el candado", async () => {
    estado.candado = false;
    expect((await sincronizar()).ocupado).toBe(true);
    expect(estado.solicitudesRpc).toHaveLength(0);
  });
  it("no avanza el checkpoint cuando falla su lectura", async () => {
    estado.fallarEstado = true;
    await expect(sincronizar()).rejects.toThrow("base no disponible");
    expect(estado.solicitudesRpc).toHaveLength(0);
  });
  it("no asigna a una solicitud distinta un préstamo sin transacción preparada", async () => {
    estado.tablas.prepared_transactions = [];
    await sincronizar();
    expect(estado.tablas.loans[0].application_id).toBeNull();
    expect(estado.tablas.loan_applications[0].status).toBe("approved");
  });
  it("al liberar garantía avisa una sola vez a quien la puso, con el monto", async () => {
    const depositor = Keypair.random().publicKey();
    estado.tablas.wallets.push({ address: depositor, profile_id: "garante" });
    estado.eventos = [evento(), eventoConDatos("collateral_released", "tx-release", 0, [1n, depositor], { amount: 250_000_000n })];
    await sincronizar();
    await sincronizar();
    const avisos = (estado.tablas.notifications ?? []).filter((n) => n.type === "collateral_released");
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ profile_id: "garante", payload: { prestamo: 1, monto: 25 } });
  });

  it("al terminar de pagar avisa una sola vez a quien pidió el crédito", async () => {
    await sincronizar();
    estado.estadoPrestamo = "Repaid";
    estado.eventos = [evento(), eventoConDatos("loan_repaid", "tx-fin", 0, [1n], { principal: 1000000000n })];
    await sincronizar();
    await sincronizar();
    const avisos = (estado.tablas.notifications ?? []).filter((n) => n.type === "loan_repaid");
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ profile_id: "student", payload: { prestamo: 1 } });
  });

  it("avisa el pago final aunque el lector se ponga al día con el préstamo ya pagado", async () => {
    estado.estadoPrestamo = "Repaid";
    estado.eventos = [evento(), eventoConDatos("loan_repaid", "tx-fin", 0, [1n], { principal: 1000000000n })];
    await sincronizar();
    expect((estado.tablas.notifications ?? []).filter((n) => n.type === "loan_repaid")).toHaveLength(1);
  });

  it("indexa rescates, reparte rendimiento y reconstruye la reserva de forma idempotente", async () => {
    const depositor = Keypair.random().publicKey();
    const usdc = 10_000_000n;
    estado.eventos = [
      eventoConDatos("collateral_deposited", "tx-deposit", 0, [1n, depositor], { depositor, amount: 125n * usdc }),
      evento(),
      eventoConDatos("yield_position_funded", "tx-open", 1, [1n, 1n], {
        liquid_reserve: 20n * usdc, invested_basis: 105n * usdc, shares: 105n * usdc,
      }),
      eventoConDatos("collateral_released", "tx-release", 0, [1n, depositor], { amount: 2n * usdc }),
      eventoConDatos("yield_claim_pending", "tx-release", 1, [1n, 1n], {
        loan_id: 1n, depositor, basis: 3n * usdc, shares: 3n * usdc, platform_share_bps: 2500,
      }),
      eventoConDatos("yield_claim_settled", "tx-claim", 0, [1n, 1n], {
        loan_id: 1n, depositor, basis: 3n * usdc, amount_out: 6n * usdc,
        realized_yield: 3n * usdc, platform_share: 7_500_000n, depositor_share: 52_500_000n,
      }),
      eventoConDatos("collateral_returned", "tx-liquidate", 0, [1n, depositor], { amount: 15n * usdc }),
      eventoConDatos("loan_liquidated", "tx-liquidate", 1, [1n], {
        taken: 3n * usdc, principal_due: 3n * usdc, interest_due: 0n, late_fee: 0n,
      }),
    ];

    expect((await sincronizar()).pendientes).toBe(0);
    expect(estado.tablas.yield_positions).toHaveLength(1);
    expect(estado.tablas.yield_positions[0].liquid_reserve_usd).toBeCloseTo(0);
    expect(estado.tablas.yield_reserve_movements).toHaveLength(3);
    expect(estado.tablas.yield_claims).toHaveLength(1);
    expect(estado.tablas.yield_claims[0]).toMatchObject({ status: "paid", amount_out_usd: 6, realized_yield_usd: 3 });
    expect(estado.tablas.loans[0].yield_accrued).toBeCloseTo(3);
    expect(estado.tablas.loans[0].yield_to_depositor).toBeCloseTo(2.25);
    expect(estado.tablas.platform_revenue.filter((r) => r.type === "yield_share")).toHaveLength(1);

    await sincronizar();
    expect(estado.tablas.platform_revenue.filter((r) => r.type === "yield_share")).toHaveLength(1);
    expect(estado.tablas.loans[0].yield_accrued).toBeCloseTo(3);
  });
});
