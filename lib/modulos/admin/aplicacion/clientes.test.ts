import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";

const m = vi.hoisted(() => ({
  filas: [] as Record<string, unknown>[],
  congeladas: new Set<string>(),
  auditoria: [] as unknown[][],
  avisos: [] as unknown[][],
  busquedas: [] as unknown[],
  saldo: 5n as bigint | Error,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/comun/api", () => ({
  ErrorApi: class extends Error {
    constructor(msg: string, public status = 400) {
      super(msg);
    }
  },
  auditar: async (...a: unknown[]) => { m.auditoria.push(a); },
  notificar: async (...a: unknown[]) => { m.avisos.push(a); },
}));
vi.mock("@/lib/cadena/pagos", () => ({
  saldoUsdcConfirmado: async () => {
    if (m.saldo instanceof Error) throw m.saldo;
    return m.saldo;
  },
}));
vi.mock("@/lib/modulos/admin/adaptadores/clientes", () => ({
  buscar: async (b: unknown) => {
    m.busquedas.push(b);
    return m.filas;
  },
  porId: async (id: string) => m.filas.find((f) => f.id === id) ?? null,
  actividad: async () => ({ congelamiento: null, kyc: "approved", cuentaConPasskey: true, envios: [], cobros: [], prestamos: { activos: 0, total: 0 } }),
  cambiarCongelada: async (id: string, c: unknown) => {
    const ya = m.congeladas.has(id);
    if (c ? ya : !ya) return false;
    if (c) m.congeladas.add(id);
    else m.congeladas.delete(id);
    return true;
  },
}));

const { buscarClientes, congelarCliente, descongelarCliente, detalleCliente } = await import("@/lib/modulos/admin/aplicacion/clientes");
const fila = (id: string, role = "personal") => ({
  id, full_name: id, handle: id, email: `${id}@x.test`, role, created_at: "2026-01-01", frozen_at: null, wallet: `C${id}`,
});
const op = { id: "op" } as Usuario;

beforeEach(() => {
  Object.assign(m, { filas: [fila("ana"), fila("op", "operator")], congeladas: new Set(), auditoria: [], avisos: [], busquedas: [], saldo: 5n });
});

describe("buscar", () => {
  it("interpreta el texto y marca a quién es del equipo", async () => {
    const r = await buscarClientes("@ana");
    expect(m.busquedas[0]).toEqual({ por: "handle", valor: "ana" });
    expect(r.map((c) => [c.handle, c.esEquipo])).toEqual([["ana", false], ["op", true]]);
  });

  it("pide un texto que alcance para buscar", async () => {
    await expect(buscarClientes("a")).rejects.toThrow("al menos 3 letras");
  });
});

describe("detalle", () => {
  it("trae la actividad y el saldo, y deja constancia de quién lo vio", async () => {
    const d = await detalleCliente(op, "ana");
    expect(d).toMatchObject({ handle: "ana", saldo: "5", cuentaConPasskey: true });
    expect(m.auditoria).toEqual([["op", "customer_viewed", "profile", "ana"]]);
  });

  it("sin red el detalle sale igual, sin saldo", async () => {
    m.saldo = new Error("rpc caído");
    expect((await detalleCliente(op, "ana")).saldo).toBeNull();
  });

  it("un id que no existe", async () => {
    await expect(detalleCliente(op, "nadie")).rejects.toThrow("no encontrado");
  });
});

describe("congelar", () => {
  it("congela con motivo, avisa al cliente y no se repite", async () => {
    await congelarCliente(op, "ana", "Reclamo por fraude");
    expect(m.auditoria).toContainEqual(["op", "customer_frozen", "profile", "ana", { motivo: "Reclamo por fraude" }]);
    expect(m.avisos).toEqual([["ana", "account_frozen", {}]]);
    await expect(congelarCliente(op, "ana", "otra vez")).rejects.toThrow("ya está congelada");
  });

  it("no congela al equipo ni la propia cuenta", async () => {
    m.filas.push(fila("admin", "admin"));
    await expect(congelarCliente(op, "admin", "x")).rejects.toThrow("desde Equipo");
    await expect(congelarCliente(op, "op", "x")).rejects.toThrow("propia cuenta");
  });

  it("descongela solo lo congelado", async () => {
    await expect(descongelarCliente(op, "ana")).rejects.toThrow("no está congelada");
    await congelarCliente(op, "ana", "Reclamo por fraude");
    await descongelarCliente(op, "ana");
    expect(m.avisos.at(-1)).toEqual(["ana", "account_unfrozen", {}]);
  });
});
