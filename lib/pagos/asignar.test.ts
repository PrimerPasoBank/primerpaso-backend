import { describe, expect, it } from "vitest";
import type { EventoUsdc } from "@/lib/cadena/lector";
import { asignarMovimientos } from "@/lib/pagos/asignar";

const ev = (id: string, de: string | null, para: string, stroops = 10n): EventoUsdc => ({
  id,
  de,
  para,
  stroops,
  txHash: `tx-${id}`,
  fecha: "2026-12-23T00:00:00Z",
  ledger: 1,
});
const cuentas = new Map([
  ["GANA", "ana"],
  ["GCARLOS", "carlos"],
]);

describe("asignarMovimientos", () => {
  it("un envío entre dos clientes queda como salida para uno y entrada para el otro", () => {
    const filas = asignarMovimientos([ev("1", "GANA", "GCARLOS")], cuentas);
    expect(filas.map((f) => [f.profile_id, f.direction, f.counterparty])).toEqual([
      ["ana", "out", "GCARLOS"],
      ["carlos", "in", "GANA"],
    ]);
  });

  it("un depósito desde fuera de la app es solo una entrada", () => {
    const filas = asignarMovimientos([ev("2", "GEXTERNA", "GANA")], cuentas);
    expect(filas).toEqual([expect.objectContaining({ profile_id: "ana", direction: "in", counterparty: "GEXTERNA" })]);
  });

  it("el USDC creado por el emisor entra sin contraparte", () => {
    expect(asignarMovimientos([ev("3", null, "GCARLOS")], cuentas)).toEqual([
      expect.objectContaining({ direction: "in", counterparty: null, amount_stroops: 10 }),
    ]);
  });

  it("ignora lo que pasa entre cuentas ajenas", () => {
    expect(asignarMovimientos([ev("4", "GOTRA", "GAJENA")], cuentas)).toEqual([]);
  });

  it("conserva el id del evento y el hash para no duplicar ni perder el comprobante", () => {
    const [f] = asignarMovimientos([ev("0000000099-3", "GANA", "GEXTERNA")], cuentas);
    expect(f).toMatchObject({ event_id: "0000000099-3", tx_hash: "tx-0000000099-3", address: "GANA" });
  });
});
