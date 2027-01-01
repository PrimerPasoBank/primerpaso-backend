import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const perfil = vi.fn();
vi.mock("@/lib/cadena/credito", () => ({
  esDireccionStellar: (a: string) => /^[CG][A-Z2-7]{55}$/.test(a),
  perfilCrediticio: perfil,
}));
const { GET } = await import("@/app/api/verificar/[address]/route");

const pedir = (address: string) =>
  GET(new Request(`http://x/api/verificar/${address}`), { params: Promise.resolve({ address }) });
const VALIDA = `G${"A".repeat(55)}`;

describe("/api/verificar/[address]", () => {
  it("rechaza una dirección que no es de Stellar sin leer la red", async () => {
    const res = await pedir("hola");
    expect(res.status).toBe(400);
    expect(perfil).not.toHaveBeenCalled();
  });

  it("devuelve el perfil público sin pedir sesión", async () => {
    perfil.mockResolvedValueOnce({ address: VALIDA, puntaje: 700 });
    const res = await pedir(VALIDA);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ perfil: { address: VALIDA, puntaje: 700 } });
  });

  it("si la red falla responde 503, no un error interno", async () => {
    perfil.mockRejectedValueOnce(new Error("rpc caído"));
    const res = await pedir(VALIDA);
    expect(res.status).toBe(503);
  });
});
