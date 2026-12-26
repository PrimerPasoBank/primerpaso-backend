import { describe, expect, it } from "vitest";
import { montoDeCuota, proximaCuota, type CuotaPendiente } from "@/lib/modulos/credito/dominio/cuota";

const AHORA = new Date("2026-12-10T12:00:00Z");
const cuota = (number: number, due_at: string, extra: Partial<CuotaPendiente> = {}): CuotaPendiente => ({
  loan_id: "l1",
  number,
  due_at,
  principal_due: 50,
  interest_due: 1.25,
  paid_at: null,
  total: 6,
  ...extra,
});

describe("próxima cuota", () => {
  it("es la primera sin pagar, con capital más interés", () => {
    const r = proximaCuota([cuota(1, "2026-11-15T00:00:00Z", { paid_at: "2026-11-14T00:00:00Z" }), cuota(3, "2027-01-15T00:00:00Z"), cuota(2, "2026-12-15T00:00:00Z")], AHORA);
    expect(r).toEqual({ prestamoId: "l1", numero: 2, total: 6, vence: "2026-12-15T00:00:00Z", monto: 51.25, atrasada: false, dias: 5 });
  });

  it("una vencida sin pagar aparece atrasada, con los días que pasaron", () => {
    const r = proximaCuota([cuota(2, "2026-12-07T12:00:00Z")], AHORA);
    expect(r).toMatchObject({ atrasada: true, dias: 3 });
  });

  it("entre varios préstamos, la que vence antes", () => {
    const r = proximaCuota([cuota(1, "2026-12-20T00:00:00Z"), cuota(4, "2026-12-12T00:00:00Z", { loan_id: "l2" })], AHORA);
    expect(r).toMatchObject({ prestamoId: "l2", numero: 4 });
  });

  it("sin cuotas por pagar no hay próxima", () => {
    expect(proximaCuota([], AHORA)).toBeNull();
    expect(proximaCuota([cuota(1, "2026-11-01T00:00:00Z", { paid_at: "2026-11-05T00:00:00Z" })], AHORA)).toBeNull();
  });

  it("redondea a centavos sin errores de coma flotante", () => {
    expect(montoDeCuota({ principal_due: 16.6666667, interest_due: 0.1 })).toBe(16.77);
    expect(montoDeCuota({ principal_due: 0.1, interest_due: 0.2 })).toBe(0.3);
  });
});
