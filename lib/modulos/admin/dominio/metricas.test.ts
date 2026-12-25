import { describe, expect, it } from "vitest";
import { diaAntes, serie, sumar, tasaDeCobro, variacion, type Dia } from "@/lib/modulos/admin/dominio/metricas";

const d = (dia: string, envios: number, volumen = 0n): Dia => ({ dia, envios, volumen, cobrosCreados: 0, cobrosPagados: 0, altas: 0 });

describe("métricas", () => {
  it("cuenta días hacia atrás cruzando meses y años", () => {
    expect(diaAntes("2027-01-01", 1)).toBe("2026-12-31");
    expect(diaAntes("2026-03-01", 1)).toBe("2026-02-28");
  });

  it("la serie tiene todos los días del período, en orden, con ceros en los huecos", () => {
    const s = serie([d("2026-12-03", 2), d("2026-11-01", 9)], "2026-12-03", 3);
    expect(s.map((x) => [x.dia, x.envios])).toEqual([
      ["2026-12-01", 0],
      ["2026-12-02", 0],
      ["2026-12-03", 2],
    ]);
  });

  it("suma el volumen exacto en stroops", () => {
    expect(sumar([d("a", 1, 9_007_199_254_740_993n), d("b", 2, 7n)])).toMatchObject({ envios: 3, volumen: 9_007_199_254_741_000n });
  });

  it("compara con el período anterior solo si había algo", () => {
    expect(variacion(15, 10)).toBe(50);
    expect(variacion(5, 10)).toBe(-50);
    expect(variacion(5, 0)).toBeNull();
    expect(tasaDeCobro({ cobrosCreados: 3, cobrosPagados: 2 })).toBe(67);
    expect(tasaDeCobro({ cobrosCreados: 0, cobrosPagados: 0 })).toBeNull();
  });
});
