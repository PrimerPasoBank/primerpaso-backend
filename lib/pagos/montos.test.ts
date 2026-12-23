import { describe, expect, it } from "vitest";
import { stroopsATexto, textoAStroops } from "@/lib/pagos/montos";

describe("montos", () => {
  it.each([["20", "200000000"], ["20,5", "205000000"], ["20.50", "205000000"], [" 0,01 ", "100000"], ["99999999.99", "999999999900000"]])(
    "%j se entiende", (texto, esperado) => expect(String(textoAStroops(texto))).toBe(esperado));

  it.each(["", "0", "0,00", "-1", "+5", "1e3", "1.000", "1,000", "1.000,50", "20,505", "abc", "0x10", ".5", "5.", "100000000"])(
    "%j se rechaza en vez de adivinar", (texto) => expect(() => textoAStroops(texto)).toThrow());

  it("muestra el monto exacto, con dos decimales como mínimo", () => {
    expect(stroopsATexto(200_000_000n)).toBe("20,00");
    expect(stroopsATexto(12_345_000_000_000n)).toBe("1.234.500,00");
    expect(stroopsATexto(1n)).toBe("0,0000001");
    expect(stroopsATexto(90_071_992_547_409_930_000n)).toBe("9.007.199.254.740,993");
  });
});
