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
const orden: string[] = [];
const lector = { activo: false };
vi.mock("@/lib/pagos/movimientos", () => ({
  lectorActivo: () => lector.activo,
  actualizarCuenta: async () => {
    orden.push("actualizar");
  },
  listarMovimientos: async () => {
    orden.push("listar");
    return { movimientos: [] };
  },
}));
const cuota = vi.fn();
vi.mock("@/lib/modulos/credito/aplicacion/cuota", () => ({ proximaCuotaDe: cuota }));
const PENDIENTES = { pedidos: [], identidad: null, sinPasskey: false };
const pendientes = vi.fn();
vi.mock("@/lib/modulos/cuenta/aplicacion/pendientes", () => ({ pendientesDe: pendientes }));

const { GET } = await import("@/app/api/cuenta/resumen/route");
const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA" };
const PROXIMA = { prestamoId: "l1", numero: 2, total: 6, vence: "2026-12-15T12:00:00Z", monto: 51.25, atrasada: false, dias: 5 };

beforeEach(() => {
  vi.clearAllMocks();
  orden.length = 0;
  lector.activo = false;
  sesion.mockResolvedValue(ana);
  saldo.mockResolvedValue({ saldo: 1_000_000_000n });
  pendientes.mockResolvedValue(PENDIENTES);
});

it("devuelve el saldo con la próxima cuota", async () => {
  cuota.mockResolvedValue(PROXIMA);
  const res = await GET();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ activa: true, saldo: "1000000000", movimientos: [], proximaCuota: PROXIMA, pendientes: PENDIENTES });
});

it("trae los pendientes en el mismo viaje, pedidos antes de esperar el saldo", async () => {
  cuota.mockResolvedValue(null);
  pendientes.mockImplementation(async () => {
    orden.push("pendientes");
    return { ...PENDIENTES, identidad: "rechazada" };
  });
  saldo.mockImplementation(async () => {
    orden.push("saldo");
    return { saldo: 5n };
  });
  const { pendientes: p } = await (await GET()).json();
  expect(p.identidad).toBe("rechazada");
  expect(pendientes).toHaveBeenCalledWith(ana);
  expect(orden.indexOf("pendientes")).toBeLessThan(orden.indexOf("saldo"));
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

it("sin el lector, importa después de leer el saldo y lista al final", async () => {
  cuota.mockResolvedValue(null);
  saldo.mockImplementation(async () => {
    orden.push("saldo");
    return { saldo: 5n };
  });
  await GET();
  expect(orden).toEqual(["saldo", "actualizar", "listar"]);
});

it("con el lector activo, saldo, pendientes y movimientos salen a la vez", async () => {
  lector.activo = true;
  cuota.mockResolvedValue(null);
  let liberar: () => void = () => {};
  saldo.mockImplementation(
    () =>
      new Promise((ok) => {
        liberar = () => ok({ saldo: 5n });
      }),
  );
  const res = GET();
  // El saldo todavía no llegó y los movimientos ya se pidieron.
  await new Promise((r) => setTimeout(r, 10));
  expect(orden).toEqual(["actualizar", "listar"]);
  liberar();
  expect((await res).status).toBe(200);
});
