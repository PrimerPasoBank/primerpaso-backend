import { expect, it } from "vitest";
import { titulo, type Contexto } from "@/lib/pagos/describir";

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
  expect(t("otra")).toEqual({ titulo: "Recibido de otra cuenta", nota: "GABCDE…MNOPQR" });
  expect(t("otra", "in", null).titulo).toBe("Dinero de prueba");
});
