import { describe, expect, it } from "vitest";
import { filtrosSchema, hayFiltros, mesDe, montoDe, parametrosDe, rangoDelMes } from "@/lib/pagos/filtros-movimientos";

describe("rangoDelMes", () => {
  it("empieza y termina a las 00:00 de La Paz", () => {
    expect(rangoDelMes("2026-12")).toEqual({ desde: "2026-12-01T00:00:00-04:00", hasta: "2027-01-01T00:00:00-04:00" });
    expect(rangoDelMes("2027-02")).toEqual({ desde: "2027-02-01T00:00:00-04:00", hasta: "2027-03-01T00:00:00-04:00" });
  });

  it("las 23:30 del 30 de noviembre en La Paz son de noviembre aunque en UTC ya sea diciembre", () => {
    const { desde } = rangoDelMes("2026-12");
    expect(new Date("2026-12-01T03:30:00Z") < new Date(desde)).toBe(true);
  });
});

describe("parametrosDe", () => {
  it("sin filtros no agrega nada", () => {
    expect(parametrosDe({ filtro: "todos" })).toEqual({});
    expect(hayFiltros({ filtro: "todos" })).toBe(false);
  });

  it("cada filtro pasa a su parámetro", () => {
    expect(parametrosDe({ filtro: "entradas" })).toEqual({ p_direccion: "in" });
    expect(parametrosDe({ filtro: "salidas" })).toEqual({ p_direccion: "out" });
    expect(parametrosDe({ filtro: "credito" })).toEqual({ p_credito: true });
  });

  it("un texto que es monto busca también ese monto exacto", () => {
    expect(parametrosDe({ q: "carlos" })).toEqual({ p_texto: "carlos" });
    expect(parametrosDe({ q: "10,50" })).toEqual({ p_texto: "10,50", p_monto: 105_000_000 });
    expect(montoDe("1.5")).toBe(15_000_000);
    // "1.000" puede ser uno o mil: con dinero no se adivina, se busca solo como texto.
    expect(montoDe("1.000")).toBeUndefined();
    expect(montoDe("0")).toBeUndefined();
  });

  it("el mes pasa como rango", () => {
    expect(parametrosDe({ mes: "2026-12" })).toEqual({ p_desde: "2026-12-01T00:00:00-04:00", p_hasta: "2027-01-01T00:00:00-04:00" });
  });
});

describe("filtrosSchema", () => {
  it("valida y limpia lo que llega en la URL", () => {
    expect(filtrosSchema.parse({})).toEqual({ filtro: "todos" });
    expect(filtrosSchema.parse({ q: "  ana  ", mes: "2026-12" })).toEqual({ filtro: "todos", q: "ana", mes: "2026-12" });
    expect(filtrosSchema.parse({ q: "   " }).q).toBeUndefined();
  });

  it("rechaza filtros, meses y búsquedas fuera de lo esperado", () => {
    expect(filtrosSchema.safeParse({ filtro: "todo" }).success).toBe(false);
    expect(filtrosSchema.safeParse({ mes: "2026-13" }).success).toBe(false);
    expect(filtrosSchema.safeParse({ mes: "1999-01" }).success).toBe(false);
    expect(filtrosSchema.safeParse({ q: "x".repeat(41) }).success).toBe(false);
  });
});

describe("mesDe", () => {
  it("usa la hora de La Paz para decidir el mes", () => {
    expect(mesDe(new Date("2026-12-15T12:00:00Z"))).toBe("2026-12");
    expect(mesDe(new Date("2027-01-01T03:59:59Z"))).toBe("2026-12");
    expect(mesDe(new Date("2027-01-01T04:00:00Z"))).toBe("2027-01");
  });
});
