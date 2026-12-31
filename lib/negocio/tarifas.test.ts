import { expect, it } from "vitest";
import { comision, REFERENCIA } from "@/lib/negocio/tarifas";
import { textoAStroops as usd } from "@/lib/pagos/montos";

it("enviar y cobrar no cuestan nada", () => {
  expect(comision("envio", "gratis", usd("500"))).toBe(0n);
  expect(comision("cobro", "familia", usd("500"))).toBe(0n);
});

it("cambiar a bolivianos cobra el porcentaje o el mínimo", () => {
  expect(comision("cambio", "gratis", usd("20"))).toBe(usd("1"));
  expect(comision("cambio", "gratis", usd("200"))).toBe(usd("2"));
  expect(comision("cambio", "familia", usd("20"))).toBe(usd("0.80"));
  expect(comision("cambio", "familia", usd("200"))).toBe(usd("1.20"));
});

it("redondea hacia arriba al centavo", () => {
  expect(comision("cambio", "gratis", usd("100.01"))).toBe(usd("1.01"));
});

it("cambiar a bolivianos cuesta menos que en Meru y nunca da pérdida, en los dos planes", () => {
  for (const monto of ["20", "50", "100", "200", "500", "1000", "3000"]) {
    for (const plan of ["gratis", "familia"] as const) {
      const cobro = comision("cambio", plan, usd(monto));
      expect(cobro, `${plan}, US$ ${monto}`).toBeLessThan(REFERENCIA.meruCambio(usd(monto)));
      expect(cobro, `${plan}, US$ ${monto}`).toBeGreaterThan(REFERENCIA.costoCambio);
    }
  }
});
