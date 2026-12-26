import { describe, expect, it } from "vitest";
import { conTiempos, medir, serverTiming } from "@/lib/comun/tiempos";

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("tiempos por fase", () => {
  it("suma cada fase del pedido, también las que corren en paralelo", async () => {
    const { resultado, fases } = conTiempos(async () => {
      await Promise.all([medir("db", () => esperar(20)), medir("red", () => esperar(30))]);
      await medir("db", () => esperar(10));
      return "ok";
    });
    expect(await resultado).toBe("ok");
    expect(fases.get("db")).toBeGreaterThanOrEqual(25);
    expect(fases.get("red")).toBeGreaterThanOrEqual(25);
  });

  it("dos pedidos a la vez no mezclan sus tiempos", async () => {
    const a = conTiempos(() => medir("db", () => esperar(5)));
    const b = conTiempos(() => medir("red", () => esperar(5)));
    await Promise.all([a.resultado, b.resultado]);
    expect([...a.fases.keys()]).toEqual(["db"]);
    expect([...b.fases.keys()]).toEqual(["red"]);
  });

  it("mide aunque la fase falle, y fuera de un pedido solo corre", async () => {
    const { resultado, fases } = conTiempos(() => medir("red", () => Promise.reject(new Error("caída"))));
    await expect(resultado).rejects.toThrow("caída");
    expect(fases.has("red")).toBe(true);
    expect(await medir("db", async () => 7)).toBe(7);
  });

  it("arma la cabecera y descarta nombres raros", () => {
    const f = new Map([["sesion", 12.34], ["red", 80], ["mal nombre", 1]]);
    expect(serverTiming(f, 95.06)).toBe("sesion;dur=12.3, red;dur=80.0, total;dur=95.1");
    expect(serverTiming(new Map())).toBe("");
  });
});
