import { describe, expect, it } from "vitest";
import { saludDelLector } from "@/lib/modulos/admin/dominio/lector";

const AHORA = new Date("2026-12-01T12:00:00Z");
const hace = (s: number) => new Date(AHORA.getTime() - s * 1000).toISOString();

describe("salud del lector", () => {
  it("al día: pocos ledgers de atraso y avanzando", () => {
    expect(saludDelLector({ ledgerLector: 1000, actualizado: hace(10), ultimoLedgerRed: 1008, ahora: AHORA })).toEqual({
      estado: "al_dia",
      atraso: 8,
      segundosDeAtraso: 40,
      segundosSinAvanzar: 10,
    });
  });

  it("atrasado: avanza pero le faltan más de 12 ledgers", () => {
    expect(saludDelLector({ ledgerLector: 1000, actualizado: hace(10), ultimoLedgerRed: 1100, ahora: AHORA }).estado).toBe("atrasado");
  });

  it("detenido: el cursor no se movió en más de 5 minutos, aunque no sepamos la red", () => {
    expect(saludDelLector({ ledgerLector: 1000, actualizado: hace(301), ultimoLedgerRed: null, ahora: AHORA })).toMatchObject({
      estado: "detenido",
      atraso: null,
    });
  });

  it("sin datos: el lector nunca corrió", () => {
    expect(saludDelLector({ ledgerLector: null, actualizado: null, ultimoLedgerRed: 5, ahora: AHORA }).estado).toBe("sin_datos");
  });

  it("un nodo de la red atrasado no da atraso negativo", () => {
    expect(saludDelLector({ ledgerLector: 1000, actualizado: hace(1), ultimoLedgerRed: 990, ahora: AHORA }).atraso).toBe(0);
  });
});
