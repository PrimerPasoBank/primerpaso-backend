import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
  revisarSesionStaff: () => ({ ok: true }),
}));
const leer = vi.fn();
const cambiar = vi.fn();
vi.mock("@/lib/pagos/limite-diario-admin", async (original) => ({
  ...(await original<typeof import("@/lib/pagos/limite-diario-admin")>()),
  limiteDiarioUsd: leer,
  cambiarLimiteDiario: cambiar,
}));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({}) }));

const { GET, PUT } = await import("@/app/api/admin/limite-diario/route");
const pedido = (body: unknown) => new Request("http://x/api/admin/limite-diario", { method: "PUT", body: JSON.stringify(body) });
const usuario = (role: string) => ({ id: "u1", handle: "u", role, esStaff: role === "admin" || role === "operator", wallet: null });

beforeEach(() => {
  vi.clearAllMocks();
  leer.mockResolvedValue(1000);
  cambiar.mockImplementation(async (_id: string, usd: number) => usd);
});

it("el admin lo lee y lo cambia; el cambio lleva su id para la auditoría", async () => {
  sesion.mockResolvedValue(usuario("admin"));
  expect(await (await GET()).json()).toEqual({ usd: 1000 });
  const res = await PUT(pedido({ usd: "250.50" }));
  expect(await res.json()).toEqual({ usd: 250.5 });
  expect(cambiar).toHaveBeenCalledWith("u1", 250.5);
});

it("un operador o un cliente no pueden ni verlo ni cambiarlo", async () => {
  for (const rol of ["operator", "personal"]) {
    sesion.mockResolvedValue(usuario(rol));
    expect((await GET()).status).toBe(403);
    expect((await PUT(pedido({ usd: 5 }))).status).toBe(403);
  }
  expect(cambiar).not.toHaveBeenCalled();
});

it("rechaza cero, más de un millón o más de 2 decimales", async () => {
  sesion.mockResolvedValue(usuario("admin"));
  for (const usd of [0, 2_000_000, 10.123, "abc"]) expect((await PUT(pedido({ usd }))).status).toBe(400);
  expect(cambiar).not.toHaveBeenCalled();
});
