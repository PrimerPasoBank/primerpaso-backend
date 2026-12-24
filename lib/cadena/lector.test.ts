import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/cadena/stellar", () => ({ USDC_CONTRACT_ID: "C", conReintentos: (f: () => unknown) => f(), rpcServer: () => ({}) }));
const { interpretarEvento, ledgerDelCursor } = await import("@/lib/cadena/lector");

const base = { id: "0000000001-1", txHash: "tx", fecha: "2026-12-23T00:00:00Z", ledger: 10 };

describe("interpretarEvento", () => {
  it("una transferencia entre dos cuentas", () => {
    expect(interpretarEvento({ ...base, topics: ["transfer", "GA", "GB", "USDC"], valor: 5n })).toMatchObject({
      de: "GA",
      para: "GB",
      stroops: 5n,
    });
  });

  it("con memo el monto viene dentro de un mapa", () => {
    expect(interpretarEvento({ ...base, topics: ["transfer", "GA", "CB"], valor: { amount: 7n } })?.stroops).toBe(7n);
  });

  it("la creación de USDC llega sin emisor", () => {
    expect(interpretarEvento({ ...base, topics: ["mint", "GB"], valor: 3n })).toMatchObject({ de: null, para: "GB" });
  });

  it("descarta lo que no mueve dinero entre cuentas", () => {
    expect(interpretarEvento({ ...base, topics: ["transfer", "GA", "GA"], valor: 5n })).toBeNull();
    expect(interpretarEvento({ ...base, topics: ["transfer", "GA", "GB"], valor: 0n })).toBeNull();
    expect(interpretarEvento({ ...base, topics: ["burn", "GA"], valor: 5n })).toBeNull();
    expect(interpretarEvento({ ...base, topics: ["approve", "GA", "GB"], valor: 5n })).toBeNull();
  });
});

it("el cursor lleva el ledger en sus 32 bits altos", () => {
  const cursor = `${(123n << 32n) + 5n}-0`;
  expect(ledgerDelCursor(cursor)).toBe(123);
});
