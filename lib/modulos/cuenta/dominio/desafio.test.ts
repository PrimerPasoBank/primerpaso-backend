import { describe, expect, it } from "vitest";
import { desafioDeClientData, revisarClientData } from "./desafio";

const DESAFIO = "q3v1Ue2k8V0aZ7xY_Pp-Lm";
const datos = (o: Record<string, unknown>) => Buffer.from(JSON.stringify(o));
const valido = { type: "webauthn.get", challenge: DESAFIO, origin: "https://app.primerpaso.bo" };
const esperado = { desafio: DESAFIO, tipo: "webauthn.get" as const, origenes: ["https://app.primerpaso.bo"] };

describe("desafíos de la passkey", () => {
  it("saca el desafío de clientDataJSON", () => {
    expect(desafioDeClientData(datos(valido).toString("base64url"))).toBe(DESAFIO);
  });

  it("rechaza una respuesta ilegible o sin desafío", () => {
    expect(() => desafioDeClientData("%%%")).toThrow(/no se puede leer/);
    expect(() => desafioDeClientData(datos({ type: "webauthn.create" }).toString("base64url"))).toThrow(/desafío válido/);
    expect(() => desafioDeClientData(datos({ challenge: "corto" }).toString("base64url"))).toThrow(/desafío válido/);
  });

  it("acepta la firma de este desafío, del tipo y origen esperados", () => {
    expect(() => revisarClientData(datos(valido), esperado)).not.toThrow();
  });

  it("rechaza otro desafío, otro tipo u otro origen", () => {
    expect(() => revisarClientData(datos({ ...valido, challenge: "otroDesafioDistinto123" }), esperado)).toThrow(/no corresponde/);
    expect(() => revisarClientData(datos({ ...valido, type: "webauthn.create" }), esperado)).toThrow(/otra operación/);
    expect(() => revisarClientData(datos({ ...valido, origin: "https://malo.com" }), esperado)).toThrow(/no permitido/);
    expect(() => revisarClientData(Buffer.from("no-json"), esperado)).toThrow(/no se puede leer/);
  });
});
