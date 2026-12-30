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

const { GET } = await import("@/app/api/cobros/resumen/route");
const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA" };
const pedir = (q = "") => GET(new Request(`http://x/api/cobros/resumen${q}`));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  sesion.mockResolvedValue(ana);
  rpc.mockResolvedValue({ data: [{ cobrado: 2_370_000_000, pagos: 3, abiertos: 4, por_cobrar: 350_000_000 }], error: null });
});

it("da lo cobrado en el mes pedido, con su rango en hora de La Paz, y los cobros abiertos", async () => {
  const res = await pedir("?mes=2026-12");
  expect(res.status).toBe(200);
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(rpc).toHaveBeenCalledWith("resumen_cobros", { p_perfil: "ana", p_desde: "2026-12-01T00:00:00-04:00", p_hasta: "2027-01-01T00:00:00-04:00" });
  expect((await res.json()).resumen).toEqual({ mes: "2026-12", cobrado: "2370000000", pagos: 3, abiertos: 4, porCobrar: "350000000" });
});

it("sin ?mes= usa el mes actual de La Paz", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T02:00:00Z")); // 31-dic, 22:00 en La Paz
  expect((await (await pedir()).json()).resumen.mes).toBe("2026-12");
});

it("un mes inválido responde 400 sin consultar; si la base falla, 503", async () => {
  expect((await pedir("?mes=2026-13")).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
  expect((await pedir("?mes=2026-12")).status).toBe(503);
});

it("sin sesión no responde datos", async () => {
  sesion.mockResolvedValue(null);
  expect((await pedir()).status).toBe(401);
});
