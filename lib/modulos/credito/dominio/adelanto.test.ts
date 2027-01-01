import { describe, expect, it } from "vitest";
import { cotizarAdelanto, interesPorVenir, periodosIniciados, type PrestamoParaAdelantar } from "@/lib/modulos/credito/dominio/adelanto";

const U = 10_000_000n;
const MES = 2_592_000n; // 30 días, como period_seconds del contrato
const INICIO = 1_000_000n;
// $1.200 en 12 cuotas al 8% anual: el capital de cada cuota es $100.
const prestamo = (extra: Partial<PrestamoParaAdelantar> = {}): PrestamoParaAdelantar => ({
  principal: 1200n * U,
  principalPaid: 0n,
  installments: 12,
  rateBps: 800,
  firstDueTs: INICIO + MES,
  periodSeconds: MES,
  ...extra,
});

describe("periodos iniciados (igual que periodos_iniciados del contrato)", () => {
  it("antes de la primera cuota corre el periodo 1", () => {
    expect(periodosIniciados(prestamo(), INICIO)).toBe(1);
    expect(periodosIniciados(prestamo(), INICIO + MES)).toBe(1);
  });

  it("un segundo después de cada vencimiento empieza el siguiente", () => {
    expect(periodosIniciados(prestamo(), INICIO + MES + 1n)).toBe(2);
    expect(periodosIniciados(prestamo(), INICIO + 2n * MES + 1n)).toBe(3);
  });

  it("no pasa de la cantidad de cuotas", () => {
    expect(periodosIniciados(prestamo(), INICIO + 100n * MES)).toBe(12);
  });
});

describe("interés que falta cobrar si se paga según el calendario", () => {
  it("en el periodo 1 quedan los 11 periodos siguientes", () => {
    // saldo de cada periodo k: 1200 − 100·(k−1); interés = saldo · 800 / 10000 / 12
    let esperado = 0n;
    for (let k = 2; k <= 12; k++) esperado += ((1200n - 100n * BigInt(k - 1)) * U * 800n) / 10_000n / 12n;
    expect(interesPorVenir(prestamo(), INICIO)).toBe(esperado);
  });

  it("si ya pagó de más, los periodos que vienen cobran sobre lo que de verdad debe", () => {
    // Pagó $600 en el periodo 1: del 2 al 7 el saldo es 600; después baja con el calendario.
    const p = prestamo({ principalPaid: 600n * U });
    let esperado = 0n;
    for (let k = 2; k <= 12; k++) {
      const pagado = 100n * BigInt(k - 1) > 600n ? 100n * BigInt(k - 1) : 600n;
      esperado += ((1200n - pagado) * U * 800n) / 10_000n / 12n;
    }
    expect(interesPorVenir(p, INICIO)).toBe(esperado);
  });

  it("en el último periodo ya no queda interés por venir", () => {
    expect(interesPorVenir(prestamo(), INICIO + 100n * MES)).toBe(0n);
  });
});

describe("cotizar el pago adelantado", () => {
  it("saldar hoy: todo el capital más el interés ya corrido; el ahorro es el interés que no se cobra", () => {
    const q = cotizarAdelanto(prestamo({ principalPaid: 100n * U }), { interestDue: 8n * U, principalOutstanding: 1100n * U }, INICIO + MES + 1n);
    expect(q.capital).toBe(1100n * U);
    expect(q.interes).toBe(8n * U);
    expect(q.total).toBe(1108n * U);
    expect(q.ahorro).toBe(interesPorVenir(prestamo({ principalPaid: 100n * U }), INICIO + MES + 1n));
    expect(q.ahorro > 0n).toBe(true);
  });
});
