import { describe, expect, it, vi } from "vitest";
import type { EventoUsdc } from "@/lib/cadena/lector";
import type { FilaMovimiento } from "@/lib/pagos/asignar";
import type { Envio } from "@/lib/pagos/repositorio";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/cadena/lector", () => ({ leerEventosUsdc: vi.fn() }));
vi.mock("@/lib/pagos/transferencias", () => ({ confirmarDesdeRed: vi.fn() }));
vi.mock("@/lib/pagos/repositorio", () => ({ pendientesPorHash: vi.fn() }));
vi.mock("@/lib/comun/eventos", () => ({ registrarEventos: vi.fn() }));
const { procesarRonda } = await import("@/lib/pagos/lector");
type Deps = Parameters<typeof procesarRonda>[0];

const ev = (id: string, de: string | null, para: string): EventoUsdc => ({
  id, de, para, stroops: 10n, txHash: `tx-${id}`, fecha: "2026-12-23T00:00:00Z", ledger: 5,
});

function base(over: Partial<Deps> = {}) {
  const estado = {
    cursor: "c0" as string | null,
    movimientos: [] as FilaMovimiento[],
    eventos: [] as { clave: string }[],
    envios: [{ id: "t1", tx_hash: "tx-1", status: "pending" }] as Envio[],
  };
  const deps: Deps = {
    leerCursor: async () => estado.cursor,
    leerRed: async () => ({ eventos: [ev("1", "GANA", "GCARLOS"), ev("2", "GEXTERNA", "GANA")], cursor: "c1", hasta: 99, alDia: true }),
    cuentas: async () => new Map([["GANA", "ana"], ["GCARLOS", "carlos"]]),
    guardarMovimientos: async (f) => { estado.movimientos.push(...f); },
    pendientesPorHash: async (hashes) => estado.envios.filter((e) => e.tx_hash !== null && hashes.includes(e.tx_hash) && e.status === "pending"),
    confirmar: async (e) => { const antes = e.status; e.status = "confirmed"; return antes === "pending"; },
    registrarEventos: async (e) => { estado.eventos.push(...e); },
    guardarCursor: async (previo, nuevo) => {
      if (estado.cursor !== previo) return false;
      estado.cursor = nuevo;
      return true;
    },
    ...over,
  };
  return { estado, deps };
}

describe("una ronda del lector", () => {
  it("guarda los movimientos, confirma el envío de la app y avanza el cursor", async () => {
    const { estado, deps } = base();
    const r = await procesarRonda(deps);
    expect(r).toEqual({ movimientos: 3, confirmados: 1, hasta: 99, alDia: true, cursorGuardado: true });
    expect(estado.envios[0].status).toBe("confirmed");
    expect(estado.cursor).toBe("c1");
    // Dos entradas (Carlos recibe de Ana; Ana recibe de afuera): un evento por cada una.
    expect(estado.eventos.map((e) => e.clave)).toEqual(["mov:1:GCARLOS", "mov:2:GANA"]);
  });

  it("si guardar falla, el cursor no avanza y la próxima ronda vuelve a leer lo mismo", async () => {
    const { estado, deps } = base({ guardarMovimientos: async () => { throw new Error("base caída"); } });
    await expect(procesarRonda(deps)).rejects.toThrow("base caída");
    expect(estado.cursor).toBe("c0");
  });

  it("si otro lector movió el cursor, este no lo pisa", async () => {
    const { estado, deps } = base({ leerCursor: async () => "c-viejo" });
    const r = await procesarRonda(deps);
    expect(r.cursorGuardado).toBe(false);
    expect(estado.cursor).toBe("c0");
  });

  it("sin nada nuevo no escribe en la base", async () => {
    const guardarMovimientos = vi.fn();
    const registrarEventos = vi.fn();
    const guardarCursor = vi.fn();
    const { deps } = base({
      leerRed: async () => ({ eventos: [], cursor: "c0", hasta: 99, alDia: true }),
      guardarMovimientos,
      registrarEventos,
      guardarCursor,
    });
    expect(await procesarRonda(deps)).toMatchObject({ movimientos: 0, cursorGuardado: true });
    expect(guardarMovimientos).not.toHaveBeenCalled();
    expect(registrarEventos).not.toHaveBeenCalled();
    expect(guardarCursor).not.toHaveBeenCalled();
  });
});
