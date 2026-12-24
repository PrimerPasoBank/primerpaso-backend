import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { firmaDe, esCuentaPasskey } = await import("./operacion");

const asercion = { authenticatorData: "YWJj", clientDataJSON: "eyJ9", signature: "MEUC" };

describe("firma de una operación de contrato", () => {
  it("acepta una transacción firmada (cuenta clásica)", () => {
    expect(firmaDe({ signedXdr: "AAAA" })).toEqual({ signedXdr: "AAAA" });
  });

  it("acepta la firma de la passkey con su desafío", () => {
    expect(firmaDe({ desafio: "desafio_123", asercion })).toEqual({ desafio: "desafio_123", asercion });
  });

  it("rechaza lo incompleto o con caracteres fuera de base64url", () => {
    expect(firmaDe({})).toBeNull();
    expect(firmaDe({ desafio: "d" })).toBeNull();
    expect(firmaDe({ desafio: "d", asercion: { ...asercion, signature: "no válido" } })).toBeNull();
    expect(firmaDe({ desafio: "d+/", asercion })).toBeNull();
  });

  it("distingue las cuentas con passkey por su dirección C…", () => {
    expect(esCuentaPasskey("CARM23GWITYWTWWQ7HKAZ74GH4TFO3UI6IBDAN4V2LWQMD6P3VGJSAK6")).toBe(true);
    expect(esCuentaPasskey("GBSAUPHFJT526CUAYIF3ZQ6JDP3OKPFJF3UU5QOHAPADYYVTUFK3L5O5")).toBe(false);
  });
});
