import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ rpc }) }));

const { GET } = await import("@/app/api/movimientos/resumen/route");
const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA" };
const pedir = (q = "") => GET(new Request(`http://x/api/movimientos/resumen${q}`));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  sesion.mockResolvedValue(ana);
  rpc.mockResolvedValue({ data: [{ entro: 3_000_000_000, salio: 1_250_000_000, cantidad: 7 }], error: null });
});

it("suma el mes pedido con su rango en hora de La Paz y da la diferencia", async () => {
  const res = await pedir("?mes=2026-12");
  expect(res.status).toBe(200);
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(rpc).toHaveBeenCalledWith("resumen_movimientos", { p_perfil: "ana", p_desde: "2026-12-01T00:00:00-04:00", p_hasta: "2027-01-01T00:00:00-04:00" });
  expect((await res.json()).resumen).toEqual({ mes: "2026-12", entro: "3000000000", salio: "1250000000", diferencia: "1750000000", cantidad: 7 });
});

it("sin ?mes= usa el mes actual de La Paz, aunque en UTC ya sea el siguiente", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T02:00:00Z")); // 31-dic, 22:00 en La Paz
  expect((await (await pedir()).json()).resumen.mes).toBe("2026-12");
});

it("un mes inválido responde 400 sin consultar; si la base falla, 503", async () => {
  expect((await pedir("?mes=diciembre")).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
  expect((await pedir("?mes=2026-12")).status).toBe(503);
});

it("sin sesión no responde datos", async () => {
  sesion.mockResolvedValue(null);
  expect((await pedir("?mes=2026-12")).status).toBe(401);
});
