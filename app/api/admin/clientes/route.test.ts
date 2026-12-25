import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.hoisted(() => ({ rol: "operator" as string | null }));
vi.mock("@/lib/comun/api", async (original) => {
  const real = await original<typeof import("@/lib/comun/api")>();
  return {
    ...real,
    exigirUsuario: async (roles?: string[]) => {
      if (!sesion.rol) throw new real.ErrorApi("No autenticado", 401);
      if (roles && !roles.includes(sesion.rol)) throw new real.ErrorApi("No tienes permiso para esta acción", 403);
      return { id: "staff", role: sesion.rol };
    },
  };
});
const app = vi.hoisted(() => ({
  buscarClientes: vi.fn(async () => []),
  detalleCliente: vi.fn(async () => ({})),
  congelarCliente: vi.fn(async () => {}),
  descongelarCliente: vi.fn(async () => {}),
}));
vi.mock("@/lib/modulos/admin/aplicacion/clientes", () => app);

const lista = await import("@/app/api/admin/clientes/route");
const uno = await import("@/app/api/admin/clientes/[id]/route");
const congelar = await import("@/app/api/admin/clientes/[id]/congelar/route");
const descongelar = await import("@/app/api/admin/clientes/[id]/descongelar/route");

const ID = "8f9a2c34-1b6d-4e2a-9c3f-0a1b2c3d4e5f";
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (body?: unknown) => new Request("http://x", { method: "POST", body: body ? JSON.stringify(body) : undefined });

beforeEach(() => {
  vi.clearAllMocks();
  sesion.rol = "operator";
});

describe("clientes para el equipo", () => {
  it("un cliente o alguien sin sesión no busca ni ve detalles", async () => {
    sesion.rol = "personal";
    expect((await lista.GET(new Request("http://x?q=@ana"))).status).toBe(403);
    expect((await uno.GET(new Request("http://x"), params(ID))).status).toBe(403);
    sesion.rol = null;
    expect((await lista.GET(new Request("http://x?q=@ana"))).status).toBe(401);
    expect(app.buscarClientes).not.toHaveBeenCalled();
  });

  it("operación busca y ve el detalle; un id inválido es 404", async () => {
    expect((await lista.GET(new Request("http://x?q=%40ana"))).status).toBe(200);
    expect(app.buscarClientes).toHaveBeenCalledWith("@ana");
    expect((await uno.GET(new Request("http://x"), params("no-es-uuid"))).status).toBe(404);
  });

  it("congelar pide motivo", async () => {
    const malo = await congelar.POST(post({ motivo: " " }), params(ID));
    expect(malo.status).toBe(400);
    expect((await malo.json()).error).toBe("Escribe el motivo");
    expect((await congelar.POST(post({ motivo: "Reclamo por fraude" }), params(ID))).status).toBe(200);
    expect(app.congelarCliente).toHaveBeenCalledWith({ id: "staff", role: "operator" }, ID, "Reclamo por fraude");
  });

  it("descongelar es solo de un admin", async () => {
    expect((await descongelar.POST(post(), params(ID))).status).toBe(403);
    sesion.rol = "admin";
    expect((await descongelar.POST(post(), params(ID))).status).toBe(200);
  });
});
