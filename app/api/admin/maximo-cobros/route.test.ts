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
vi.mock("@/lib/modulos/cobros/aplicacion/maximo-admin", async (original) => ({
  ...(await original<typeof import("@/lib/modulos/cobros/aplicacion/maximo-admin")>()),
  maximoCobrosAbiertos: leer,
  cambiarMaximoCobros: cambiar,
}));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({}) }));

const { GET, PUT } = await import("@/app/api/admin/maximo-cobros/route");
const pedido = (body: unknown) => new Request("http://x/api/admin/maximo-cobros", { method: "PUT", body: JSON.stringify(body) });
const usuario = (role: string) => ({ id: "u1", handle: "u", role, esStaff: role === "admin" || role === "operator", wallet: null });

beforeEach(() => {
  vi.clearAllMocks();
  leer.mockResolvedValue(20);
  cambiar.mockImplementation(async (_id: string, n: number) => n);
});

it("el admin lo lee y lo cambia; el cambio lleva su id para la auditoría", async () => {
  sesion.mockResolvedValue(usuario("admin"));
  expect(await (await GET()).json()).toEqual({ maximo: 20 });
  const res = await PUT(pedido({ maximo: "50" }));
  expect(await res.json()).toEqual({ maximo: 50 });
  expect(cambiar).toHaveBeenCalledWith("u1", 50);
});

it("un operador o un cliente no pueden ni verlo ni cambiarlo", async () => {
  for (const rol of ["operator", "personal"]) {
    sesion.mockResolvedValue(usuario(rol));
    expect((await GET()).status).toBe(403);
    expect((await PUT(pedido({ maximo: 5 }))).status).toBe(403);
  }
  expect(cambiar).not.toHaveBeenCalled();
});

it("acepta solo números enteros de 1 a 200", async () => {
  sesion.mockResolvedValue(usuario("admin"));
  for (const maximo of [0, 201, 2.5, "abc"]) {
    const res = await PUT(pedido({ maximo }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/de 1 a 200/);
  }
  expect(cambiar).not.toHaveBeenCalled();
});
