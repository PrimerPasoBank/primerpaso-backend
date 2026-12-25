import { describe, expect, it } from "vitest";
import { interpretar } from "@/lib/modulos/admin/dominio/busqueda";

describe("buscador de clientes", () => {
  it.each([
    ["@Ana_Rojas", { por: "handle", valor: "ana_rojas" }],
    [" Ana@Example.test ", { por: "email", valor: "ana@example.test" }],
    ["885B6121-598D-49D7-AEFD-3856A07C6F14", { por: "id", valor: "885b6121-598d-49d7-aefd-3856a07c6f14" }],
    ["CARM23GWITYWTWWQ7HKAZ74GH4TFO3UI6IBDAN4V2LWQMD6P3VGJSAK6", { por: "cuenta", valor: "CARM23GWITYWTWWQ7HKAZ74GH4TFO3UI6IBDAN4V2LWQMD6P3VGJSAK6" }],
    ["carlos  mamani", { por: "nombre", valor: "carlos mamani" }],
  ])("reconoce %s", (texto, esperado) => {
    expect(interpretar(texto)).toEqual(esperado);
  });

  it("sin @ un usuario se busca como nombre (y también encuentra handles parecidos)", () => {
    expect(interpretar("ana_rojas")).toEqual({ por: "nombre", valor: "ana rojas" });
  });

  it("no busca con textos vacíos, cortos o solo comodines", () => {
    expect(interpretar("")).toBeNull();
    expect(interpretar("ab")).toBeNull();
    expect(interpretar("%%%")).toBeNull();
    expect(interpretar("_ _")).toBeNull();
  });
});
