import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({}) }));
const { limitadorEnMemoria } = await import("@/lib/seguridad/limitador");

describe("limitador en memoria", () => {
  it("deja pasar hasta el máximo dentro de la ventana", async () => {
    const l = limitadorEnMemoria(() => 0);
    const r = [];
    for (let i = 0; i < 4; i++) r.push(await l.sumar("k", 3, 60));
    expect(r).toEqual([true, true, true, false]);
  });

  it("al pasar la ventana vuelve a contar desde cero", async () => {
    let t = 0;
    const l = limitadorEnMemoria(() => t);
    for (let i = 0; i < 3; i++) await l.sumar("k", 2, 60);
    t = 60_000;
    expect(await l.sumar("k", 2, 60)).toBe(true);
  });

  it("cada clave cuenta por separado", async () => {
    const l = limitadorEnMemoria(() => 0);
    await l.sumar("a", 1, 60);
    expect(await l.sumar("b", 1, 60)).toBe(true);
  });
});
