import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";

const U = 10_000_000n;
const m = {
  fila: null as null | { student_id: string; depositor_address: string; borrower_address: string; application_id: string | null; status: string },
  puede: true,
  onchain: null as unknown,
  cotizacion: null as unknown,
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/comun/api", () => ({
  ErrorApi: class extends Error {
    constructor(
      msg: string,
      public status = 400,
    ) {
      super(msg);
    }
  },
}));
vi.mock("@/lib/modulos/credito/adaptadores/repositorio", () => ({ prestamoPorId: async () => m.fila }));
vi.mock("@/lib/modulos/credito/aplicacion/prestamos", () => ({ puedeVerPrestamo: async () => m.puede }));
vi.mock("@/lib/cadena/soroban", () => ({
  aUsdc: (s: bigint) => Number(s) / 1e7,
  leerPrestamo: async () => m.onchain,
  cotizarPago: async () => m.cotizacion,
}));

const { adelantoDe } = await import("@/lib/modulos/credito/aplicacion/adelanto");
const ana = { id: "ana" } as Usuario;
const MES = 2_592_000n;
const AHORA = new Date(1_000_000_000);

beforeEach(() => {
  m.fila = { student_id: "ana", depositor_address: "G", borrower_address: "C", application_id: null, status: "active" };
  m.puede = true;
  m.onchain = {
    principal: 1200n * U,
    principal_paid: 0n,
    installments: 12,
    terms: { rate_bps: 800 },
    first_due_ts: 1_000_000n + MES,
    period_seconds: MES,
  };
  m.cotizacion = { interest_due: 8n * U, principal_outstanding: 1200n * U };
});

describe("cotización del pago adelantado", () => {
  it("devuelve en dólares cuánto cuesta saldar hoy y cuánto se ahorra", async () => {
    const q = await adelantoDe(ana, 7, AHORA);
    expect(q).toMatchObject({ capital: 1200, interes: 8, total: 1208 });
    expect(q.ahorro).toBeGreaterThan(0);
  });

  it("no existe o no es tuyo: no cotiza", async () => {
    m.fila = null;
    await expect(adelantoDe(ana, 7, AHORA)).rejects.toThrow("No encontramos ese crédito");
    m.fila = { student_id: "otro", depositor_address: "G", borrower_address: "C", application_id: null, status: "active" };
    m.puede = false;
    await expect(adelantoDe(ana, 7, AHORA)).rejects.toThrow("Este crédito no es tuyo");
  });

  it("un crédito pagado no tiene nada que adelantar", async () => {
    m.fila!.status = "repaid";
    await expect(adelantoDe(ana, 7, AHORA)).rejects.toThrow("Este crédito ya no está activo");
  });

  it("si la red no responde, lo dice sin inventar montos", async () => {
    m.cotizacion = null;
    await expect(adelantoDe(ana, 7, AHORA)).rejects.toThrow("No pudimos calcular");
  });
});
