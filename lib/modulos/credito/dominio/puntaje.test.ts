import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUNTAJE, calcularPuntaje, explicarPuntaje } from "@/lib/modulos/credito/dominio/puntaje";

// El contrato vive en el repo hermano; si no está al lado (p. ej. en CI), se salta.
const CONTRATO = new URL("../../../../../primerpaso-contracts/contracts/history/src/lib.rs", import.meta.url);

const registro = (aTiempo = 0, atrasadas = 0, defaults = 0) => ({ aTiempo, atrasadas, defaults });

describe("puntaje (misma fórmula que get_score del contrato history)", () => {
  it("empieza en 500 y suma 20 por cuota a tiempo, resta 40 por atraso y 150 por impago", () => {
    expect(calcularPuntaje(registro())).toBe(500);
    expect(calcularPuntaje(registro(3))).toBe(560);
    expect(calcularPuntaje(registro(3, 1))).toBe(520);
    expect(calcularPuntaje(registro(0, 0, 1))).toBe(350);
  });

  it("no baja de 300 ni pasa de 850", () => {
    expect(calcularPuntaje(registro(0, 0, 5))).toBe(300);
    expect(calcularPuntaje(registro(40))).toBe(850);
  });
});

describe("explicación del puntaje", () => {
  it("sin historial dice que se empieza en 500 y cómo subir", () => {
    const e = explicarPuntaje({ puntaje: 500, ...registro() });
    expect(e.nivel).toBe("Sin historial todavía");
    expect(e.partes).toEqual([{ texto: "Todos empiezan con 500", puntos: 500 }]);
    expect(e.consejo).toBe("Cada cuota que pagas a tiempo te suma 20 puntos.");
  });

  it("cuenta de dónde sale cada punto", () => {
    const e = explicarPuntaje({ puntaje: 520, ...registro(3, 1) });
    expect(e.partes).toEqual([
      { texto: "Todos empiezan con 500", puntos: 500 },
      { texto: "3 cuotas a tiempo", puntos: 60 },
      { texto: "1 cuota con atraso", puntos: -40 },
    ]);
    expect(e.consejo).toBe("Un atraso resta 40 puntos: paga antes de la fecha y recuperas 20 por cuota.");
  });

  it("el nivel sigue al puntaje", () => {
    expect(explicarPuntaje({ puntaje: 720, ...registro(11) }).nivel).toBe("Muy bueno");
    expect(explicarPuntaje({ puntaje: 620, ...registro(6) }).nivel).toBe("Bueno");
    expect(explicarPuntaje({ puntaje: 540, ...registro(2) }).nivel).toBe("En construcción");
    expect(explicarPuntaje({ puntaje: 350, ...registro(0, 0, 1) }).nivel).toBe("Por mejorar");
  });

  it("con un impago, el consejo explica cómo se recupera", () => {
    const e = explicarPuntaje({ puntaje: 350, ...registro(0, 0, 1) });
    expect(e.partes.at(-1)).toEqual({ texto: "1 crédito sin pagar", puntos: -150 });
    expect(e.consejo).toBe("Un crédito sin pagar resta 150 puntos. Pagar a tiempo un crédito nuevo es la forma de recuperarlos.");
  });
});

describe("los números son los del contrato", () => {
  it.skipIf(!existsSync(CONTRATO))("coinciden con las constantes de contracts/history", () => {
    const fuente = readFileSync(CONTRATO, "utf8");
    const constante = (nombre: string) => Number(new RegExp(`const ${nombre}: i64 = (-?\\d+);`).exec(fuente)?.[1]);
    expect({
      base: constante("PUNTAJE_BASE"),
      aTiempo: constante("PUNTOS_A_TIEMPO"),
      atraso: constante("PUNTOS_ATRASO"),
      impago: constante("PUNTOS_DEFAULT"),
      minimo: constante("PUNTAJE_MIN"),
      maximo: constante("PUNTAJE_MAX"),
    }).toEqual(PUNTAJE);
  });
});
