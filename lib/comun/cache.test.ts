import { describe, expect, it, vi } from "vitest";
import { cachePorClave, cacheUnica } from "@/lib/comun/cache";

describe("caché en memoria", () => {
  it("guarda hasta que vence y después vuelve a cargar", async () => {
    let t = 0;
    const cargar = vi.fn(async (k: string) => `${k}-${t}`);
    const c = cachePorClave(cargar, { ms: 1000, ahora: () => t });
    expect(await c.leer("a")).toBe("a-0");
    t = 999;
    expect(await c.leer("a")).toBe("a-0");
    t = 1000;
    expect(await c.leer("a")).toBe("a-1000");
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it("mil pedidos a la vez hacen una sola carga", async () => {
    let liberar: (v: number) => void = () => {};
    const cargar = vi.fn(() => new Promise<number>((ok) => (liberar = ok)));
    const c = cachePorClave(cargar, { ms: 1000 });
    const pedidos = Array.from({ length: 1000 }, () => c.leer("x"));
    liberar(42);
    expect(new Set(await Promise.all(pedidos))).toEqual(new Set([42]));
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it("un error no se guarda: el siguiente pedido reintenta", async () => {
    const cargar = vi.fn().mockRejectedValueOnce(new Error("base caída")).mockResolvedValueOnce("ok");
    const c = cachePorClave(cargar, { ms: 1000 });
    await expect(c.leer("k")).rejects.toThrow("base caída");
    expect(await c.leer("k")).toBe("ok");
  });

  it("no crece sin límite: descarta lo más viejo", async () => {
    const c = cachePorClave(async (k: number) => k, { ms: 60_000, maximo: 3 });
    for (const k of [1, 2, 3, 4]) await c.leer(k);
    expect(c.tamano()).toBe(3);
  });

  it("olvidar una clave o todo obliga a cargar de nuevo", async () => {
    const cargar = vi.fn(async (k: string) => k);
    const c = cachePorClave(cargar, { ms: 60_000 });
    await c.leer("a");
    await c.leer("b");
    c.olvidar("a");
    await c.leer("a");
    await c.leer("b");
    expect(cargar).toHaveBeenCalledTimes(3);
    c.olvidar();
    expect(c.tamano()).toBe(0);
  });

  it("un valor único se comporta igual", async () => {
    const cargar = vi.fn(async () => ({ tasa: 1200 }));
    const c = cacheUnica(cargar, { ms: 60_000 });
    await Promise.all([c.leer(), c.leer()]);
    expect(cargar).toHaveBeenCalledTimes(1);
    c.olvidar();
    await c.leer();
    expect(cargar).toHaveBeenCalledTimes(2);
  });
});
