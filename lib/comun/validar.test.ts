import { describe, expect, it } from "vitest";
import { z } from "zod";
import { mensajeDeValidacion, validar } from "./validar";

const esquema = z.object({
  monto: z.number().positive(),
  concepto: z.string().min(3, "Escribe para qué es el cobro"),
  otro: z.string(),
});

const error = (datos: unknown) => {
  const r = esquema.safeParse(datos);
  if (r.success) throw new Error("debía fallar");
  return mensajeDeValidacion(r.error);
};

describe("mensajeDeValidacion", () => {
  it("usa el mensaje propio del esquema", () => {
    expect(error({ monto: 1, concepto: "a", otro: "x" })).toBe("Escribe para qué es el cobro");
  });

  it("cambia el mensaje en inglés de zod por el nombre del campo en español", () => {
    expect(error({ monto: -1, concepto: "almuerzo", otro: "x" })).toBe("Revisa el monto");
    expect(error({ concepto: "almuerzo", otro: "x" })).toBe("Revisa el monto");
  });

  it("si el campo no tiene nombre conocido pide revisar los datos", () => {
    expect(error({ monto: 1, concepto: "almuerzo" })).toBe("Revisa los datos e intenta de nuevo");
  });
});

describe("validar", () => {
  it("devuelve los datos válidos y lanza un 400 con el mensaje si no lo son", () => {
    expect(validar(esquema, { monto: 2, concepto: "pasaje", otro: "x" })).toEqual({ monto: 2, concepto: "pasaje", otro: "x" });
    expect(() => validar(esquema, null)).toThrow(expect.objectContaining({ status: 400, message: "Revisa los datos e intenta de nuevo" }));
  });
});
