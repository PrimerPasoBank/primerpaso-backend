import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  cursor: { ledger: 1000, updated_at: "2026-12-01T11:59:50Z" } as { ledger: number; updated_at: string } | null,
  red: 1005 as number | Error,
  conteos: [3, 1],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/comun/api", () => ({ ErrorApi: class extends Error {} }));
vi.mock("@/lib/cadena/stellar", () => ({
  rpcServer: () => ({
    getLatestLedger: async () => {
      if (m.red instanceof Error) throw m.red;
      return { sequence: m.red };
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from: (tabla: string) => {
      let vencidos = false;
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = () => q;
      q.lt = () => {
        vencidos = true;
        return q;
      };
      q.maybeSingle = async () => ({ data: tabla === "chain_cursors" ? m.cursor : null, error: null });
      q.then = (ok: (v: unknown) => unknown) => ok({ count: vencidos ? m.conteos[1] : m.conteos[0], error: null });
      return q;
    },
  }),
}));

const { estadoOperacion } = await import("@/lib/modulos/admin/aplicacion/operacion");
const AHORA = new Date("2026-12-01T12:00:00Z");

beforeEach(() => {
  Object.assign(m, { cursor: { ledger: 1000, updated_at: "2026-12-01T11:59:50Z" }, red: 1005, conteos: [3, 1] });
});

describe("estado de la operación", () => {
  it("junta la salud del lector y los envíos sin resolver", async () => {
    expect(await estadoOperacion(AHORA)).toEqual({
      lector: { estado: "al_dia", atraso: 5, segundosDeAtraso: 25, segundosSinAvanzar: 10, ledger: 1000, ultimoLedgerRed: 1005, actualizado: "2026-12-01T11:59:50Z" },
      envios: { pendientes: 3, vencidosSinResolver: 1 },
    });
  });

  it("sin red sigue respondiendo, sin atraso conocido", async () => {
    m.red = new Error("rpc caído");
    expect((await estadoOperacion(AHORA)).lector).toMatchObject({ estado: "al_dia", atraso: null, ultimoLedgerRed: null });
  });

  it("si el lector nunca corrió lo dice", async () => {
    m.cursor = null;
    expect((await estadoOperacion(AHORA)).lector.estado).toBe("sin_datos");
  });
});
