import { describe, expect, it } from "vitest";
import { estadoEnvioPasskey, venceEnvio } from "./envio";

const ahora = new Date("2026-12-23T12:00:00Z");
const vence = venceEnvio(ahora);
const despues = new Date(vence.getTime() + 1);

describe("estado de un envío con passkey", () => {
  it("vence 40 minutos después de prepararse", () => {
    expect(vence.toISOString()).toBe("2026-12-23T12:40:00.000Z");
  });

  it("con la salida vista en la red queda confirmado con ese hash, aunque la firma haya vencido", () => {
    expect(estadoEnvioPasskey({ ahora, vence, salida: { tx_hash: "abc" } })).toEqual({ estado: "confirmado", hash: "abc" });
    expect(estadoEnvioPasskey({ ahora: despues, vence, salida: { tx_hash: "abc" } })).toEqual({ estado: "confirmado", hash: "abc" });
  });

  it("sin salida y con la firma vigente sigue pendiente", () => {
    expect(estadoEnvioPasskey({ ahora, vence, salida: null })).toEqual({ estado: "pendiente" });
  });

  it("sin salida y con la firma vencida no salió y ya no puede salir", () => {
    expect(estadoEnvioPasskey({ ahora: despues, vence, salida: null })).toEqual({ estado: "fallido" });
  });
});
