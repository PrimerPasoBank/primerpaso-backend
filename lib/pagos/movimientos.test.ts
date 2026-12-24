import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { leer } = vi.hoisted(() => ({ leer: vi.fn() }));
vi.mock("@/lib/cadena/movimientos", () => ({ leerMovimientos: leer }));
vi.mock("@/lib/pagos/transferencias", () => ({ consultarEnvio: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from: () => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "order", "limit", "update"]) q[m] = () => q;
      q.maybeSingle = async () => ({ data: { movements_cursor: "c1" }, error: null });
      q.then = (ok: (v: unknown) => void) => ok({ data: [], error: null });
      return q;
    },
  }),
}));

const { actualizarCuenta } = await import("@/lib/pagos/movimientos");
import type { Usuario } from "@/lib/seguridad/auth";

let n = 0;
const nuevo = () => ({ id: `u${++n}`, wallet: `G${n}` }) as Usuario;

describe("actualizarCuenta", () => {
  beforeEach(() => leer.mockReset().mockResolvedValue({ movimientos: [], cursor: "c1", hasta: 100 }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("con el lector único activo no lee la red por cada persona", async () => {
    vi.stubEnv("LECTOR_ACTIVO", "true");
    const u = nuevo();
    await actualizarCuenta(u, { saldo: 100n, ledger: 100 });
    await actualizarCuenta(u);
    expect(leer).not.toHaveBeenCalled();
  });

  it("con el mismo saldo no vuelve a leer la red", async () => {
    const u = nuevo();
    await actualizarCuenta(u, { saldo: 100n, ledger: 100 });
    await actualizarCuenta(u, { saldo: 100n, ledger: 100 });
    expect(leer).toHaveBeenCalledOnce();
  });

  it("si el saldo cambió, lee la red", async () => {
    const u = nuevo();
    await actualizarCuenta(u, { saldo: 100n, ledger: 100 });
    await actualizarCuenta(u, { saldo: 75n, ledger: 100 });
    expect(leer).toHaveBeenCalledTimes(2);
  });

  it("pasado un minuto lee igual, aunque el saldo sea el mismo", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const u = nuevo();
    await actualizarCuenta(u, { saldo: 100n, ledger: 100 });
    vi.setSystemTime(Date.now() + 61_000);
    await actualizarCuenta(u, { saldo: 100n, ledger: 100 });
    expect(leer).toHaveBeenCalledTimes(2);
  });

  it("si la lectura falló, la siguiente vez vuelve a intentar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const u = nuevo();
    leer.mockRejectedValueOnce(new Error("rpc caído"));
    await actualizarCuenta(u, { saldo: 100n, ledger: 100 });
    await actualizarCuenta(u, { saldo: 100n, ledger: 100 });
    expect(leer).toHaveBeenCalledTimes(2);
  });

  it("si los eventos vienen de un nodo atrasado respecto del saldo, la siguiente vez vuelve a leer", async () => {
    const u = nuevo();
    // El saldo se leyó en el ledger 105, pero los eventos solo llegaron al 100.
    await actualizarCuenta(u, { saldo: 100n, ledger: 105 });
    await actualizarCuenta(u, { saldo: 100n, ledger: 105 });
    expect(leer).toHaveBeenCalledTimes(2);
  });

  it("sin saldo (pantalla de movimientos) siempre lee la red", async () => {
    const u = nuevo();
    await actualizarCuenta(u, { saldo: 100n, ledger: 100 });
    await actualizarCuenta(u);
    expect(leer).toHaveBeenCalledTimes(2);
  });
});
