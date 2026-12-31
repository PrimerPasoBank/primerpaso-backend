import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
  revisarSesionStaff: () => ({ ok: true }),
}));
const uso = vi.fn();
vi.mock("@/lib/modulos/admin/aplicacion/plan-familia", () => ({ usoDelPlanFamilia: uso }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({}) }));

const { GET } = await import("@/app/api/admin/plan-familia/route");
const pedido = (q = "") => new Request(`http://x/api/admin/plan-familia${q}`);
const usuario = (role: string) => ({ id: "u1", handle: "u", role, esStaff: role === "admin" || role === "operator", wallet: null });

beforeEach(() => {
  vi.clearAllMocks();
  uso.mockImplementation(async (mes: string) => ({ mes, familias: 12, activas: 4 }));
});

it("el admin ve el uso del mes pedido, o del actual en La Paz", async () => {
  sesion.mockResolvedValue(usuario("admin"));
  expect(await (await GET(pedido("?mes=2026-11"))).json()).toEqual({ uso: { mes: "2026-11", familias: 12, activas: 4 } });
  await GET(pedido());
  expect(uso).toHaveBeenLastCalledWith(expect.stringMatching(/^\d{4}-\d{2}$/));
});

it("un mes mal escrito se rechaza con un mensaje", async () => {
  sesion.mockResolvedValue(usuario("admin"));
  const res = await GET(pedido("?mes=diciembre"));
  expect(res.status).toBe(400);
  expect(uso).not.toHaveBeenCalled();
});

it("un operador o un cliente no lo ven", async () => {
  for (const rol of ["operator", "personal"]) {
    sesion.mockResolvedValue(usuario(rol));
    expect((await GET(pedido())).status).toBe(403);
  }
  expect(uso).not.toHaveBeenCalled();
});
