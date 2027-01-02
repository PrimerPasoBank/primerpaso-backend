// El simulador que ve el cliente antes de pedir y el cálculo del pago adelantado
// usan la misma matemática del contrato `loan`: si uno cambia, esta prueba avisa.
import { describe, expect, it } from "vitest";
import { simular } from "@/lib/modulos/credito/dominio/calculos";
import { interesPorVenir, type PrestamoParaAdelantar } from "@/lib/modulos/credito/dominio/adelanto";

const U = 10_000_000;
const MES = 2_592_000n;
const INICIO = 1_000_000n;
const aUnidades = (usd: number) => BigInt(Math.round(usd * U));

const prestamo = (usd: number, cuotas: number, pagado = 0n): PrestamoParaAdelantar => ({
  principal: aUnidades(usd),
  principalPaid: pagado,
  installments: cuotas,
  rateBps: 800,
  firstDueTs: INICIO + MES,
  periodSeconds: MES,
});

describe("simulador y pago adelantado dicen lo mismo", () => {
  it.each([
    [1200, 12],
    [1000, 10],
    [100, 3],
    [2999.99, 7],
    [3000, 1],
  ])("$%d en %d cuotas: el interés por venir en el mes 1 es el total simulado menos el primer mes", (usd, cuotas) => {
    const s = simular(usd, cuotas);
    const porVenir = interesPorVenir(prestamo(usd, cuotas), INICIO);
    expect(porVenir).toBe(aUnidades(s.interesTotal) - aUnidades(s.calendario[0].interes));
  });

  it("al día con las cuotas, lo que falta por venir coincide con el calendario simulado", () => {
    const s = simular(1000, 10);
    // Pagó las 3 primeras y corre el periodo 4.
    const pagado = aUnidades(s.calendario.slice(0, 3).reduce((a, c) => a + c.capital, 0));
    const ahora = INICIO + 3n * MES + 1n;
    const esperado = s.calendario.slice(4).reduce((a, c) => a + aUnidades(c.interes), 0n);
    expect(interesPorVenir(prestamo(1000, 10, pagado), ahora)).toBe(esperado);
  });

  it("en el último periodo ya no hay interés por ahorrar", () => {
    const ahora = INICIO + 20n * MES;
    expect(interesPorVenir(prestamo(1000, 10), ahora)).toBe(0n);
  });
});
