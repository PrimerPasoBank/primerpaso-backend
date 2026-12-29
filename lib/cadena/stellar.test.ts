import { describe, expect, it, vi } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";

vi.mock("server-only", () => ({}));
const { fuenteDeLectura } = await import("@/lib/cadena/stellar");

const lectura = Keypair.random().publicKey();
const tesoreria = Keypair.random().publicKey();

describe("fuenteDeLectura", () => {
  it("usa STELLAR_READ_SOURCE cuando está", () => {
    expect(fuenteDeLectura({ STELLAR_READ_SOURCE: lectura, TREASURY_ADDRESS: tesoreria })).toBe(lectura);
  });

  it("sin STELLAR_READ_SOURCE usa la dirección de tesorería", () => {
    expect(fuenteDeLectura({ TREASURY_ADDRESS: tesoreria })).toBe(tesoreria);
    expect(fuenteDeLectura({ STELLAR_READ_SOURCE: "", TREASURY_ADDRESS: tesoreria })).toBe(tesoreria);
  });

  it("sin ninguna, o con una que no es G…, explica qué falta", () => {
    expect(() => fuenteDeLectura({})).toThrow(/STELLAR_READ_SOURCE/);
    expect(() => fuenteDeLectura({ STELLAR_READ_SOURCE: Keypair.random().secret() })).toThrow(/G…/);
  });
});
