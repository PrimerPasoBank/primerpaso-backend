import { describe, expect, it } from "vitest";
import {
  DIAS_MAXIMO,
  esCodigo,
  estadoVisible,
  generarCodigo,
  montoAPagar,
  motivoParaNoPagar,
  vencimiento,
} from "@/lib/modulos/cobros/dominio/cobro";

const ahora = new Date("2026-12-23T12:00:00Z");
const abierto = { status: "open", expires_at: "2026-12-30T12:00:00Z", collector_id: "ana" };

describe("código del cobro", () => {
  it("tiene 10 caracteres válidos y no se repite", () => {
    const codigos = new Set(Array.from({ length: 500 }, () => generarCodigo()));
    expect(codigos.size).toBe(500);
    for (const c of codigos) expect(esCodigo(c)).toBe(true);
  });

  it("no usa caracteres que se confunden", () => {
    for (let i = 0; i < 200; i++) expect(generarCodigo()).not.toMatch(/[0O1lI]/);
  });

  it("descarta los bytes que sesgarían el reparto", () => {
    // Primero puros 255 (se descartan), después ceros (la primera letra).
    let llamada = 0;
    const codigo = generarCodigo((n) => new Uint8Array(n).fill(llamada++ === 0 ? 255 : 0));
    expect(codigo).toBe("AAAAAAAAAA");
  });

  it("reconoce un código y rechaza lo demás", () => {
    expect(esCodigo("Abcdef2345")).toBe(true);
    expect(esCodigo("abc")).toBe(false);
    expect(esCodigo("../../etc1")).toBe(false);
  });
});

describe("vencimiento", () => {
  it("7 días si no se dice, y siempre entre 1 y 30", () => {
    const dias = (d?: number) => (vencimiento(ahora, d).getTime() - ahora.getTime()) / 86_400_000;
    expect(dias()).toBe(7);
    expect(dias(0)).toBe(1);
    expect(dias(365)).toBe(DIAS_MAXIMO);
  });
});

describe("estado y pago", () => {
  it("un cobro abierto vencido se ve vencido", () => {
    expect(estadoVisible(abierto, ahora)).toBe("abierto");
    expect(estadoVisible({ ...abierto, expires_at: "2026-12-23T12:00:00Z" }, ahora)).toBe("vencido");
  });

  it("no se paga si está pagado, cancelado, vencido o es propio", () => {
    expect(motivoParaNoPagar(abierto, "carlos", ahora)).toBeNull();
    expect(motivoParaNoPagar(abierto, "ana", ahora)).toMatch(/propio/);
    expect(motivoParaNoPagar({ ...abierto, status: "paid" }, "carlos", ahora)).toMatch(/pagado/);
    expect(motivoParaNoPagar({ ...abierto, status: "cancelled" }, "carlos", ahora)).toMatch(/cancelado/);
    expect(motivoParaNoPagar({ ...abierto, expires_at: "2026-01-01T00:00:00Z" }, "carlos", ahora)).toMatch(/venció/);
  });

  it("un pedido de dinero solo lo paga la persona a quien se le pidió", () => {
    const pedido = { ...abierto, payer_id: "carlos" };
    expect(motivoParaNoPagar(pedido, "carlos", ahora)).toBeNull();
    expect(motivoParaNoPagar(pedido, "luis", ahora)).toBe("Este pedido de dinero es para otra persona");
    expect(estadoVisible({ ...pedido, status: "declined" }, ahora)).toBe("rechazado");
    expect(motivoParaNoPagar({ ...pedido, status: "declined" }, "carlos", ahora)).toMatch(/Rechazaste/);
  });

  it("con monto fijo se paga ese monto, diga lo que diga quien paga", () => {
    expect(montoAPagar({ amount_stroops: 500 }, 1n)).toBe(500n);
    expect(montoAPagar({ amount_stroops: null }, 300n)).toBe(300n);
    expect(montoAPagar({ amount_stroops: null }, null)).toBeNull();
    expect(montoAPagar({ amount_stroops: null }, 0n)).toBeNull();
  });
});
