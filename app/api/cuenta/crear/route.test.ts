import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const crearCuenta = vi.fn();
const sumar = vi.fn();
vi.mock("@/lib/comun/api", async () => {
  const { ErrorApi } = await import("@/lib/comun/errores");
  const { manejar } = await vi.importActual<typeof import("@/lib/comun/api")>("@/lib/comun/api");
  return { ErrorApi, manejar, exigirCliente: async () => ({ id: "u1", email: "ana@x.bo" }) };
});
vi.mock("@/lib/modulos/cuenta/aplicacion/crear-cuenta", () => ({ crearCuenta }));
vi.mock("@/lib/seguridad/limitador", () => ({ limitador: () => ({ sumar }) }));
const { POST } = await import("@/app/api/cuenta/crear/route");

const respuesta = {
  id: "Y3JlZGVuY2lhbA",
  rawId: "Y3JlZGVuY2lhbA",
  type: "public-key",
  response: { clientDataJSON: "eyJ0eXBlIjoid2ViYXV0aG4uY3JlYXRlIn0", attestationObject: "o2NmbXRkbm9uZQ" },
  clientExtensionResults: {},
};
const pedir = (cuerpo: unknown) =>
  POST(new Request("http://x/api/cuenta/crear", { method: "POST", body: JSON.stringify(cuerpo), headers: { "x-forwarded-for": "1.2.3.4" } }));

beforeEach(() => {
  crearCuenta.mockReset();
  sumar.mockReset().mockResolvedValue(true);
});

describe("POST /api/cuenta/crear", () => {
  it("crea la cuenta con la respuesta de la passkey", async () => {
    crearCuenta.mockResolvedValueOnce({ direccion: "C123" });
    const res = await pedir(respuesta);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ direccion: "C123" });
    expect(crearCuenta).toHaveBeenCalledWith(expect.objectContaining({ id: "u1" }), expect.objectContaining({ id: respuesta.id }));
  });

  it("rechaza una respuesta mal formada sin tocar la red", async () => {
    for (const malo of [null, { ...respuesta, type: "otro" }, { ...respuesta, response: { clientDataJSON: "no válido!" } }]) {
      const res = await pedir(malo);
      expect(res.status).toBe(400);
    }
    expect(crearCuenta).not.toHaveBeenCalled();
  });

  it("limita las creaciones por IP porque cada una cuesta comisión", async () => {
    sumar.mockResolvedValueOnce(false);
    const res = await pedir(respuesta);
    expect(res.status).toBe(429);
    expect(crearCuenta).not.toHaveBeenCalled();
    expect(sumar).toHaveBeenCalledWith(expect.stringContaining("cuenta-crear:ip:"), 3, 86_400);
  });
});
