import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/cadena/stellar", () => ({}));
vi.mock("@/lib/cadena/soroban", () => ({}));
const { interpretar } = await import("@/lib/cadena/movimientos");

const evento = (topics: unknown[], valor: unknown = 125n) => ({ id: "e1", topics, valor, txHash: "tx", fecha: "2026-12-16" });

describe("interpretar un evento de USDC", () => {
  it("distingue lo que sale, lo que entra y el dinero de prueba", () => {
    expect(interpretar(evento(["transfer", "GYO", "GOTRO", "USDC"]), "GYO")).toMatchObject({ sentido: "out", contraparte: "GOTRO", stroops: 125n });
    expect(interpretar(evento(["transfer", "GOTRO", "GYO", "USDC"]), "GYO")).toMatchObject({ sentido: "in", contraparte: "GOTRO" });
    expect(interpretar(evento(["mint", "GYO", "USDC"]), "GYO")).toMatchObject({ sentido: "in", contraparte: null });
  });

  it("lee el monto cuando el pago trae memo", () => {
    expect(interpretar(evento(["transfer", "GOTRO", "GYO"], { amount: 70n, to_muxed_id: 1n }), "GYO")?.stroops).toBe(70n);
  });

  it("ignora lo ajeno, lo que no mueve saldo y otros eventos", () => {
    expect(interpretar(evento(["transfer", "GA", "GB"]), "GYO")).toBeNull();
    expect(interpretar(evento(["transfer", "GYO", "GYO"]), "GYO")).toBeNull();
    expect(interpretar(evento(["transfer", "GA", "GYO"], 0n), "GYO")).toBeNull();
    expect(interpretar(evento(["approve", "GYO", "GB"]), "GYO")).toBeNull();
  });
});
