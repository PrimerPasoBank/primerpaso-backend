import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
  revisarSesionStaff: () => ({ ok: true }),
}));
const vigente = vi.fn();
const cambiar = vi.fn();
vi.mock("@/lib/modulos/cotizacion/aplicacion/cotizacion", () => ({ cotizacionVigente: vigente, cambiarCotizacion: cambiar }));

const { GET, PUT } = await import("@/app/api/cotizacion/route");
const OFICIAL = { bobPorUsd: "6.9600", fuente: "Banco Central de Bolivia", actualizada: "2026-12-27T00:00:00Z" };
const pedido = (body: unknown) => new Request("http://x/api/cotizacion", { method: "PUT", body: JSON.stringify(body) });
const usuario = (role: string) => ({ id: "u1", handle: "u", role, esStaff: role !== "student", wallet: null });

beforeEach(() => {
  vi.clearAllMocks();
  vigente.mockResolvedValue(OFICIAL);
});

describe("/api/cotizacion", () => {
  it("GET es público y se guarda en caché", async () => {
    const res = await GET();
    expect(await res.json()).toEqual({ cotizacion: OFICIAL });
    expect(res.headers.get("Cache-Control")).toMatch(/public/);
    expect(sesion).not.toHaveBeenCalled();
  });

  it("PUT solo lo hace el admin", async () => {
    sesion.mockResolvedValue(usuario("operator"));
    expect((await PUT(pedido({ bobPorUsd: 9.85, fuente: "Casas de cambio" }))).status).toBe(403);
    expect(cambiar).not.toHaveBeenCalled();
  });

  it("PUT valida y guarda con el id del admin", async () => {
    sesion.mockResolvedValue(usuario("admin"));
    cambiar.mockResolvedValue({ ...OFICIAL, bobPorUsd: "9.8500" });
    expect((await PUT(pedido({ bobPorUsd: 500, fuente: "x" }))).status).toBe(400);
    const res = await PUT(pedido({ bobPorUsd: 9.85, fuente: "Casas de cambio" }));
    expect((await res.json()).cotizacion.bobPorUsd).toBe("9.8500");
    expect(cambiar).toHaveBeenCalledWith("u1", { bobPorUsd: 9.85, fuente: "Casas de cambio" });
  });
});
