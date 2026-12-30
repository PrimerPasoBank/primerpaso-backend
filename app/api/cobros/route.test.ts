import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
vi.mock("@/lib/seguridad/limite", () => ({ limitarAuth: async () => null }));
const app = {
  crearCobro: vi.fn(async () => ({ codigo: "Abcdefghij" })),
  misCobros: vi.fn(async () => []),
  verCobro: vi.fn(async () => ({ codigo: "Abcdefghij" })),
  cancelarCobro: vi.fn(async () => {}),
  prepararPagoDeCobro: vi.fn(async () => ({ id: "t1" })),
};
vi.mock("@/lib/modulos/cobros/aplicacion/cobros", () => app);

const cobros = await import("@/app/api/cobros/route");
const uno = await import("@/app/api/cobros/[codigo]/route");
const preparar = await import("@/app/api/cobros/[codigo]/preparar/route");
const cancelar = await import("@/app/api/cobros/[codigo]/cancelar/route");

const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA" };
const post = (body: unknown) => new Request("http://x/api/cobros", { method: "POST", body: JSON.stringify(body) });
const params = (codigo: string) => ({ params: Promise.resolve({ codigo }) });
const CLAVE = "8f9a2c34-1b6d-4e2a-9c3f-0a1b2c3d4e5f";

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue(ana);
});

describe("/api/cobros", () => {
  it("sin sesión no se crea ni se lista", async () => {
    sesion.mockResolvedValue(null);
    expect((await cobros.POST(post({ concepto: "x" }))).status).toBe(401);
    expect((await cobros.GET()).status).toBe(401);
    expect(app.crearCobro).not.toHaveBeenCalled();
  });

  it("una cuenta congelada no crea cobros, pero sigue viendo los suyos", async () => {
    sesion.mockResolvedValue({ ...ana, congelada: true });
    const res = await cobros.POST(post({ concepto: "Almuerzo" }));
    expect(res.status).toBe(423);
    expect((await res.json()).codigo).toBe("CUENTA_CONGELADA");
    expect(app.crearCobro).not.toHaveBeenCalled();
    expect((await cobros.GET()).status).toBe(200);
  });

  it("crea con el monto en stroops y explica un dato inválido", async () => {
    const res = await cobros.POST(post({ concepto: "Almuerzo", monto: "25", dias: 3 }));
    expect(res.status).toBe(201);
    expect(app.crearCobro).toHaveBeenCalledWith(ana, { stroops: 250_000_000n, concepto: "Almuerzo", dias: 3 });
    const malo = await cobros.POST(post({ concepto: "" }));
    expect(malo.status).toBe(400);
    expect((await malo.json()).error).toBe("Escribe el concepto");
  });
});

describe("/api/cobros/[codigo]", () => {
  it("se ve sin sesión", async () => {
    sesion.mockResolvedValue(null);
    const res = await uno.GET(new Request("http://x"), params("Abcdefghij"));
    expect(res.status).toBe(200);
    expect(app.verCobro).toHaveBeenCalledWith("Abcdefghij");
  });

  it("se puede guardar unos segundos en la caché compartida, porque no depende de la sesión", async () => {
    const res = await uno.GET(new Request("http://x"), params("Abcdefghij"));
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=0, s-maxage=10, stale-while-revalidate=20");
  });

  it("pagar y cancelar exigen sesión", async () => {
    sesion.mockResolvedValue(null);
    const pedido = new Request("http://x", { method: "POST", body: JSON.stringify({ clave: CLAVE }) });
    expect((await preparar.POST(pedido, params("Abcdefghij"))).status).toBe(401);
    expect((await cancelar.POST(new Request("http://x", { method: "POST" }), params("Abcdefghij"))).status).toBe(401);
  });

  it("prepara el pago con la clave y el monto elegido", async () => {
    const pedido = new Request("http://x", { method: "POST", body: JSON.stringify({ clave: CLAVE, monto: "1.5" }) });
    expect((await preparar.POST(pedido, params("Abcdefghij"))).status).toBe(200);
    expect(app.prepararPagoDeCobro).toHaveBeenCalledWith(ana, "Abcdefghij", { stroops: 15_000_000n, clave: CLAVE });
  });
});
