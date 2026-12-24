import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({}) }));
const { crearDirectorio } = await import("@/lib/pagos/directorio");

const fila = (address: string, profile_id: string, created_at: string) => ({ address, profile_id, created_at });

describe("directorio de cuentas", () => {
  it("al empezar carga todas y después pide solo las creadas desde la última", async () => {
    const cargar = vi
      .fn()
      .mockResolvedValueOnce([fila("GANA", "ana", "2026-01-01"), fila("GCARLOS", "carlos", "2026-01-02")])
      .mockResolvedValueOnce([fila("GLUCIA", "lucia", "2026-01-03")]);
    const d = crearDirectorio(cargar, { ahora: () => 0 });
    expect((await d.cuentas()).size).toBe(2);
    const cuentas = await d.cuentas();
    expect(cargar).toHaveBeenLastCalledWith("2026-01-02");
    expect(cuentas.get("GLUCIA")).toBe("lucia");
    expect(cuentas.size).toBe(3);
  });

  it("cada tanto recarga todo: una cuenta que ya no está deja de contarse", async () => {
    let t = 0;
    const cargar = vi
      .fn()
      .mockResolvedValueOnce([fila("GANA", "ana", "2026-01-01"), fila("GVIEJA", "x", "2026-01-01")])
      .mockResolvedValueOnce([fila("GANA", "ana", "2026-01-01")]);
    const d = crearDirectorio(cargar, { recargaMs: 1000, ahora: () => t });
    await d.cuentas();
    t = 1000;
    const cuentas = await d.cuentas();
    expect(cargar).toHaveBeenLastCalledWith(null);
    expect([...cuentas.keys()]).toEqual(["GANA"]);
  });

  it("si la base falla no inventa un directorio vacío", async () => {
    const d = crearDirectorio(vi.fn().mockRejectedValue(new Error("caída")));
    await expect(d.cuentas()).rejects.toThrow("caída");
  });
});
