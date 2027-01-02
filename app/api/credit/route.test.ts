import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const perfil = { address: "GANA", puntaje: 560, aTiempo: 3, atrasadas: 0, defaults: 0, prestamosPagados: 1, credencial: null, contrato: "CHIS" };
const perfilCrediticio = vi.fn(async () => perfil);
vi.mock("@/lib/cadena/credito", () => ({ perfilCrediticio }));
vi.mock("@/lib/cadena/stellar", () => ({ balanceUsdc: async () => 125_000_000n }));

const { GET } = await import("@/app/api/credit/route");
const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "GANA" };

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue(ana);
});

describe("/api/credit", () => {
  it("sin sesión no muestra nada", async () => {
    sesion.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
  });

  it("sin cuenta creada dice dónde crearla", async () => {
    sesion.mockResolvedValue({ ...ana, wallet: null });
    const r = await GET();
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe("Primero crea tu cuenta en Perfil");
  });

  it("devuelve el puntaje con su explicación en palabras y el saldo", async () => {
    const r = await GET();
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(perfilCrediticio).toHaveBeenCalledWith("GANA");
    expect(body.saldoUsdc).toBe(12.5);
    expect(body.explicacion.nivel).toBe("En construcción");
    expect(body.explicacion.partes).toContainEqual({ texto: "3 cuotas a tiempo", puntos: 60 });
    expect(typeof body.explicacion.consejo).toBe("string");
  });
});
