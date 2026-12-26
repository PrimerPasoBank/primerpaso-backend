import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const saldo = vi.fn();
vi.mock("@/lib/cadena/pagos", () => ({ saldoEnLedger: saldo }));
vi.mock("@/lib/pagos/movimientos", () => ({
  actualizarCuenta: async () => {},
  listarMovimientos: async () => ({ movimientos: [] }),
}));
const cuota = vi.fn();
vi.mock("@/lib/modulos/credito/aplicacion/cuota", () => ({ proximaCuotaDe: cuota }));

const { GET } = await import("@/app/api/cuenta/resumen/route");
const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA" };
const PROXIMA = { prestamoId: "l1", numero: 2, total: 6, vence: "2026-12-15T12:00:00Z", monto: 51.25, atrasada: false, dias: 5 };

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue(ana);
  saldo.mockResolvedValue({ saldo: 1_000_000_000n });
});

it("devuelve el saldo con la próxima cuota", async () => {
  cuota.mockResolvedValue(PROXIMA);
  const res = await GET();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ activa: true, saldo: "1000000000", movimientos: [], proximaCuota: PROXIMA });
});

it("sin crédito, la próxima cuota es null", async () => {
  cuota.mockResolvedValue(null);
  expect((await (await GET()).json()).proximaCuota).toBeNull();
});

it("si no se puede leer el saldo, responde 503 sin inventar un saldo", async () => {
  saldo.mockRejectedValue(new Error("rpc"));
  const res = await GET();
  expect(res.status).toBe(503);
  expect((await res.json()).error).toMatch(/Tu dinero está seguro/);
});
