import { describe, expect, it } from "vitest";
import { armarRecibo, codigoDe, rolEn } from "@/lib/pagos/recibo";
import type { Envio } from "@/lib/pagos/repositorio";

const envio = (cambio: Partial<Envio> = {}) =>
  ({
    id: "1a2b3c4d-0000-4000-8000-000000000001",
    sender_id: "ana",
    recipient_id: "luis",
    amount_stroops: 255_000_000,
    fee_stroops: 0,
    note: "Almuerzo",
    status: "confirmed",
    created_at: "2026-12-28T12:00:00Z",
    confirmed_at: "2026-12-28T12:00:06Z",
    tx_hash: "abc",
    ...cambio,
  }) as Envio;

describe("rolEn", () => {
  it("quien envía lo ve siempre; quien recibe, solo confirmado; nadie más", () => {
    expect(rolEn(envio({ status: "pending" }), "ana")).toBe("enviado");
    expect(rolEn(envio(), "luis")).toBe("recibido");
    expect(rolEn(envio({ status: "pending" }), "luis")).toBeNull();
    expect(rolEn(envio({ status: "failed" }), "luis")).toBeNull();
    expect(rolEn(envio(), "carla")).toBeNull();
  });
});

describe("armarRecibo", () => {
  const de = { nombre: "Ana Rojas", handle: "ana" };
  const para = { nombre: "Luis Pérez", handle: "luis" };

  it("lleva monto exacto como texto, código corto y la fecha de confirmación", () => {
    expect(armarRecibo(envio(), "enviado", de, para)).toEqual({
      id: "1a2b3c4d-0000-4000-8000-000000000001",
      codigo: "PP-1A2B3C4D",
      rol: "enviado",
      estado: "confirmed",
      stroops: "255000000",
      costoStroops: "0",
      nota: "Almuerzo",
      fecha: "2026-12-28T12:00:06Z",
      de,
      para,
      hash: "abc",
    });
  });

  it("pendiente: fecha de creación y sin hash todavía", () => {
    const r = armarRecibo(envio({ status: "pending", confirmed_at: null }), "enviado", de, para);
    expect(r.fecha).toBe("2026-12-28T12:00:00Z");
    expect(r.hash).toBeNull();
  });

  it("el código es estable y no depende de los guiones", () => {
    expect(codigoDe("abcdef12-3456-4000-8000-000000000000")).toBe("PP-ABCDEF12");
  });
});
