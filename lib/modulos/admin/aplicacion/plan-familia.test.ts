import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const rpc = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ rpc }) }));

const { usoDelPlanFamilia } = await import("@/lib/modulos/admin/aplicacion/plan-familia");

beforeEach(() => vi.clearAllMocks());

it("pide a la base el uso del mes en hora de La Paz y dice si ya se puede cobrar", async () => {
  rpc.mockResolvedValue({ data: [{ familias: 12, activas: 4 }], error: null });
  expect(await usoDelPlanFamilia("2026-12")).toEqual({
    mes: "2026-12",
    familias: 12,
    activas: 4,
    uso: 33.3,
    umbral: 30,
    minimoDeFamilias: 10,
    listo: true,
    precioCentavos: 299,
  });
  expect(rpc).toHaveBeenCalledWith("uso_familias", { p_desde: "2026-12-01T00:00:00-04:00", p_hasta: "2027-01-01T00:00:00-04:00" });
});

it("con pocas familias no está listo aunque todas se muevan", async () => {
  rpc.mockResolvedValue({ data: [{ familias: 4, activas: 4 }], error: null });
  expect(await usoDelPlanFamilia("2026-12")).toMatchObject({ uso: 100, listo: false });
});

it("si la base falla, un error para mostrar", async () => {
  rpc.mockResolvedValue({ data: null, error: { message: "caída" } });
  await expect(usoDelPlanFamilia("2026-12")).rejects.toThrow("No pudimos calcular el uso del plan Familia");
});
