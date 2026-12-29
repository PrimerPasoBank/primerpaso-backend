import { describe, expect, it } from "vitest";
import { celda, fechaLaPaz, montoCsv, movimientosACsv } from "@/lib/pagos/csv-movimientos";

describe("celda", () => {
  it("va entre comillas y duplica las comillas internas", () => {
    expect(celda('Regalo "sorpresa"')).toBe('"Regalo ""sorpresa"""');
    expect(celda("Pasaje; ida y vuelta")).toBe('"Pasaje; ida y vuelta"');
  });

  it("una nota que empieza como fórmula no se ejecuta en la hoja de cálculo", () => {
    for (const peligro of ["=HYPERLINK(\"x\")", "+1", "-2+3", "@SUM(A1)", "\tx"]) expect(celda(peligro).startsWith(`"'`)).toBe(true);
    expect(celda("Almuerzo")).toBe('"Almuerzo"');
  });
});

describe("formato boliviano", () => {
  it("fecha en hora de La Paz y monto con coma decimal y signo", () => {
    expect(fechaLaPaz("2027-01-01T03:30:00Z")).toBe("2026-12-31 23:30");
    expect(montoCsv("-105000000")).toBe("-10,50");
    expect(montoCsv("12233733334")).toBe("1223,37");
    expect(montoCsv("5")).toBe("0,00");
  });
});

it("arma el archivo con BOM, encabezado y una fila por movimiento separada por CRLF", () => {
  const csv = movimientosACsv([
    { id: "1", tipo: "envio_enviado", titulo: "Ana Rojas", nota: "=1+1", stroops: "-100000000", fecha: "2026-12-28T15:00:00Z", link: "https://x/tx/1" },
    { id: "2", tipo: "dinero_de_prueba", titulo: "Dinero de prueba", nota: null, stroops: "50000000", fecha: "2026-12-27T15:00:00Z" },
  ]);
  expect(csv.startsWith("\uFEFF")).toBe(true);
  const lineas = csv.slice(1).split("\r\n");
  expect(lineas[0]).toBe('"Fecha";"Movimiento";"Detalle";"Monto (USD)";"Comprobante"');
  expect(lineas[1]).toBe(`"2026-12-28 11:00";"Ana Rojas";"'=1+1";-10,00;"https://x/tx/1"`);
  expect(lineas[2]).toBe('"2026-12-27 11:00";"Dinero de prueba";"";5,00;""');
  expect(lineas[3]).toBe("");
});
