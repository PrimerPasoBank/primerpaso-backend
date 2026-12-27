import { describe, expect, it } from "vitest";
import { cambioDeCotizacion, cotizacionDe } from "./cotizacion";

describe("cotizacionDe", () => {
  it("normaliza a 4 decimales venga como número o como texto", () => {
    const base = { bob_fuente: "BCB", bob_actualizado: "2026-12-27T00:00:00Z" };
    expect(cotizacionDe({ ...base, bob_por_usd: 6.96 }).bobPorUsd).toBe("6.9600");
    expect(cotizacionDe({ ...base, bob_por_usd: "9.8500" }).bobPorUsd).toBe("9.8500");
  });
});

describe("cambioDeCotizacion", () => {
  it("acepta una cotización con su fuente", () => {
    expect(cambioDeCotizacion.parse({ bobPorUsd: "9.85", fuente: " Casas de cambio " })).toEqual({ bobPorUsd: 9.85, fuente: "Casas de cambio" });
  });

  it("rechaza fuera de rango, con más de 4 decimales o sin fuente", () => {
    expect(cambioDeCotizacion.safeParse({ bobPorUsd: 0.5, fuente: "BCB" }).success).toBe(false);
    expect(cambioDeCotizacion.safeParse({ bobPorUsd: 150, fuente: "BCB" }).success).toBe(false);
    expect(cambioDeCotizacion.safeParse({ bobPorUsd: 6.123456, fuente: "BCB" }).success).toBe(false);
    expect(cambioDeCotizacion.safeParse({ bobPorUsd: 6.96, fuente: "" }).success).toBe(false);
  });
});
