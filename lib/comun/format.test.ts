import { describe, expect, it } from "vitest";
import { dinero } from "./format";

describe("dinero", () => {
  it("muestra pesos con punto de miles y coma decimal", () => {
    expect(dinero(12_345_000_000n)).toBe("$ 1.234,50");
    expect(dinero(10_000_000n)).toBe("$ 1,00");
    expect(dinero(0n)).toBe("$ 0,00");
    expect(dinero("1000000000000000")).toBe("$ 100.000.000,00");
  });

  it("redondea hacia arriba al centavo para que el monto alcance", () => {
    expect(dinero(1n)).toBe("$ 0,01");
    expect(dinero(32_100_001n)).toBe("$ 3,22");
    expect(dinero(32_100_000n)).toBe("$ 3,21");
  });

  it("marca los montos negativos", () => {
    expect(dinero(-15_000_000n)).toBe("-$ 1,50");
  });
});
