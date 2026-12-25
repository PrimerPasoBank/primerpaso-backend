import { describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/comun/api", () => ({ ErrorApi: class extends Error {} }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ rpc }) }));
const { hoyEnBolivia, metricas } = await import("@/lib/modulos/admin/aplicacion/metricas");

const fila = (dia: string, envios: number, volumen: number, altas = 0) => ({
  dia, envios, volumen_stroops: volumen, cobros_creados: 2, cobros_pagados: 1, altas,
});

describe("métricas del neobanco", () => {
  it("el día es el de Bolivia: a las 23:30 de La Paz ya es mañana en UTC", () => {
    expect(hoyEnBolivia(new Date("2026-12-02T03:30:00Z"))).toBe("2026-12-01");
  });

  it("compara la semana con la anterior y pide desde el inicio de esa", async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === "metricas_clientes"
        ? { data: [{ clientes: 10, con_usuario: 8, con_passkey: 6, congeladas: 1 }], error: null }
        : { data: [fila("2026-12-07", 4, 400, 2), fila("2026-11-30", 2, 100, 1)], error: null },
    );
    const r = await metricas(7, new Date("2026-12-07T18:00:00Z"));
    expect(rpc).toHaveBeenCalledWith("metricas_por_dia", { p_desde: "2026-11-24T04:00:00Z" });
    expect(r.serie).toHaveLength(7);
    expect(r.serie[0].dia).toBe("2026-12-01");
    expect(r.periodo).toMatchObject({ envios: 4, volumen: "400", altas: 2, tasaDeCobro: 50, variacion: { envios: 100, volumen: 300, altas: 100 } });
    expect(r.clientes).toEqual({ total: 10, conUsuario: 8, conPasskey: 6, congeladas: 1 });
  });

  it("si la base falla lo dice", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(metricas(30)).rejects.toThrow("métricas");
  });
});
