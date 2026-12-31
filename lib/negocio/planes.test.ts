import { describe, expect, it } from "vitest";
import { PLAN_FAMILIA, cobroMensual, listoParaCobrar, planDe, usoDelMes } from "@/lib/negocio/planes";

describe("plan Familia (docs/modelo-negocio.md, 3.1)", () => {
  it("cuesta US$2,99 al mes para hasta 5 personas", () => {
    expect(PLAN_FAMILIA).toMatchObject({ centavos: 299, personas: 5, umbralDeUso: 30 });
  });

  it("quien está activo en una familia tiene el plan Familia; si no, el gratis", () => {
    expect(planDe({ enFamilia: true })).toBe("familia");
    expect(planDe({ enFamilia: false })).toBe("gratis");
  });

  it("durante el piloto el plan Familia no se cobra; después, US$2,99; el gratis nunca", () => {
    expect(cobroMensual("familia", { piloto: true })).toBe(0);
    expect(cobroMensual("familia", { piloto: false })).toBe(299);
    expect(cobroMensual("gratis", { piloto: false })).toBe(0);
  });

  it("el uso del mes es el porcentaje de familias con movimiento, redondeado a un decimal", () => {
    expect(usoDelMes({ familias: 0, activas: 0 })).toBe(0);
    expect(usoDelMes({ familias: 3, activas: 1 })).toBe(33.3);
    expect(usoDelMes({ familias: 10, activas: 3 })).toBe(30);
  });

  it("se puede empezar a cobrar cuando el 30% de las familias lo usa, con al menos 10 familias", () => {
    expect(listoParaCobrar({ familias: 10, activas: 3 })).toBe(true);
    expect(listoParaCobrar({ familias: 10, activas: 2 })).toBe(false);
    // Con pocas familias el porcentaje no dice nada.
    expect(listoParaCobrar({ familias: 3, activas: 3 })).toBe(false);
  });
});
