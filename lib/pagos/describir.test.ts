import { expect, it } from "vitest";
import { contextoDe, titulo, type Contexto } from "@/lib/pagos/describir";

const c: Contexto = {
  envios: new Map([["envio", { nombre: "Carlos Mamani", nota: "materiales" }]]),
  aperturas: new Set(["abre"]),
  cuotas: new Set(["cuota"]),
  garantias: new Map([["deposito", "deposit"], ["cuota", "release"], ["retiro", "withdraw"]]),
};
const t = (tx_hash: string, direction = "in", counterparty: string | null = "GABCDEFGHIJKLMNOPQR") =>
  titulo({ tx_hash, direction, counterparty }, c);

it("los envíos muestran a la persona y la nota", () => {
  expect(t("envio", "out")).toEqual({ titulo: "Carlos Mamani", nota: "materiales" });
});

it("el crédito se explica por lo que pasó", () => {
  expect(t("abre").titulo).toBe("Crédito recibido");
  expect(t("cuota", "out").titulo).toBe("Cuota pagada");
  expect(t("cuota", "in").titulo).toBe("Garantía devuelta");
  expect(t("deposito", "out").titulo).toBe("Garantía bloqueada");
  expect(t("retiro", "in").titulo).toBe("Garantía devuelta");
});

it("lo que llega de fuera muestra la cuenta de origen", () => {
  expect(t("otra")).toEqual({ titulo: "Dinero recibido", nota: "De la cuenta GABCDE…MNOPQR" });
  expect(t("otra", "out")).toEqual({ titulo: "Dinero enviado", nota: "A la cuenta GABCDE…MNOPQR" });
  expect(t("otra", "in", null).titulo).toBe("Dinero de prueba");
});

it("arma el contexto con las filas que ya lo traen y da los mismos títulos", () => {
  const fila = (tx_hash: string, extra = {}) => ({
    tx_hash,
    envio_nombre: null,
    envio_nota: null,
    hay_envio: false,
    es_apertura: false,
    es_cuota: false,
    garantia_tipo: null,
    ...extra,
  });
  const ctx = contextoDe([
    fila("e", { hay_envio: true, envio_nombre: "Ana Rojas", envio_nota: "almuerzo" }),
    fila("p", { es_apertura: true }),
    fila("q", { es_cuota: true }),
    fila("g", { garantia_tipo: "deposit" }),
    fila("x"),
  ]);
  expect(titulo({ direction: "in", counterparty: "G", tx_hash: "e" }, ctx)).toEqual({ titulo: "Ana Rojas", nota: "almuerzo" });
  expect(titulo({ direction: "in", counterparty: "G", tx_hash: "p" }, ctx).titulo).toBe("Crédito recibido");
  expect(titulo({ direction: "out", counterparty: "G", tx_hash: "q" }, ctx).titulo).toBe("Cuota pagada");
  expect(titulo({ direction: "out", counterparty: "G", tx_hash: "g" }, ctx).titulo).toBe("Garantía bloqueada");
  expect(ctx.envios.has("x")).toBe(false);
});
