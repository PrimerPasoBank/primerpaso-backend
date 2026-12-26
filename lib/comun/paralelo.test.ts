import { describe, expect, it } from "vitest";
import { mapearConTope } from "./paralelo";

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("mapearConTope", () => {
  it("devuelve los resultados en el orden de la lista", async () => {
    const r = await mapearConTope([30, 5, 15, 1], 2, async (ms, i) => {
      await esperar(ms);
      return `${i}:${ms}`;
    });
    expect(r).toEqual(["0:30", "1:5", "2:15", "3:1"]);
  });

  it("nunca corre más tareas a la vez que el tope", async () => {
    let enCurso = 0;
    let maximo = 0;
    await mapearConTope(Array.from({ length: 20 }, (_, i) => i), 4, async () => {
      maximo = Math.max(maximo, ++enCurso);
      await esperar(2);
      enCurso--;
    });
    expect(maximo).toBe(4);
  });

  it("con lista vacía no llama a nada y si una tarea falla, falla todo", async () => {
    expect(await mapearConTope([], 5, async () => 1)).toEqual([]);
    await expect(mapearConTope([1, 2], 2, async (n) => { if (n === 2) throw new Error("red"); return n; })).rejects.toThrow("red");
  });
});
