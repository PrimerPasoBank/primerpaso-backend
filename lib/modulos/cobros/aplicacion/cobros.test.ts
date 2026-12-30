import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";
import type { Cobro } from "@/lib/modulos/cobros/dominio/cobro";

const AHORA = new Date("2026-12-01T12:00:00Z");
const inicial = () => ({
  cobros: [] as Cobro[],
  colisiones: 0,
  envios: [] as unknown[],
  maximo: 20,
});
const m = inicial();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/comun/api", () => ({ ErrorApi: class extends Error {} }));
vi.mock("@/lib/modulos/credito/adaptadores/ajustes", () => ({ ajustes: async () => ({ maximo_cobros_abiertos: m.maximo }) }));
vi.mock("@/lib/pagos/repositorio", () => ({
  perfilDe: async (id: string) => ({ nombre: id === "ana" ? "Ana Rojas" : id, handle: id === "sin_handle" ? null : id }),
}));
vi.mock("@/lib/pagos/transferencias", () => ({
  prepararEnvio: async (_u: Usuario, d: unknown) => {
    m.envios.push(d);
    return { id: "t1" };
  },
}));
vi.mock("@/lib/modulos/cobros/adaptadores/repositorio", () => ({
  insertar: async (f: Omit<Cobro, "id" | "status" | "transfer_id" | "paid_at" | "created_at">) => {
    if (m.colisiones-- > 0) return null;
    const c: Cobro = { ...f, id: `c${m.cobros.length + 1}`, status: "open", transfer_id: null, paid_at: null, created_at: AHORA.toISOString() } as Cobro;
    m.cobros.push(c);
    return c;
  },
  porCodigo: async (code: string) => m.cobros.find((c) => c.code === code) ?? null,
  deCobrador: async (id: string) => m.cobros.filter((c) => c.collector_id === id).reverse(),
  abiertos: async (id: string, ahora: Date) =>
    m.cobros.filter((c) => c.collector_id === id && c.status === "open" && new Date(c.expires_at) > ahora).length,
  cancelar: async (id: string, collector: string) => {
    const c = m.cobros.find((x) => x.id === id && x.collector_id === collector && x.status === "open");
    if (c) c.status = "cancelled";
    return Boolean(c);
  },
  pagadores: async (ids: string[]) => new Map(ids.map((id) => [id, { nombre: "Carlos", handle: "carlos" }])),
}));

const { cancelarCobro, crearCobro, misCobros, prepararPagoDeCobro, verCobro } = await import("@/lib/modulos/cobros/aplicacion/cobros");
const ana = { id: "ana", handle: "ana", fullName: "Ana Rojas", wallet: "CANA" } as Usuario;
const carlos = { id: "carlos", handle: "carlos", fullName: "Carlos", wallet: "CCARLOS" } as Usuario;
const almuerzo = { stroops: 250_000_000n, concepto: "Almuerzo del viernes" };
beforeEach(() => {
  Object.assign(m, inicial());
});

describe("crear un cobro", () => {
  it("con monto, código de 10 caracteres y 7 días por defecto", async () => {
    const c = await crearCobro(ana, almuerzo, AHORA);
    expect(c).toMatchObject({ concepto: "Almuerzo del viernes", stroops: "250000000", estado: "abierto", cobrador: { handle: "ana" } });
    expect(c.codigo).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(new Date(c.vence).getTime() - AHORA.getTime()).toBe(7 * 86_400_000);
  });

  it("sin monto: quien paga lo elige", async () => {
    expect((await crearCobro(ana, { stroops: null, concepto: "Vaquita" }, AHORA)).stroops).toBeNull();
  });

  it("si el código ya existía, prueba con otro", async () => {
    m.colisiones = 2;
    await crearCobro(ana, almuerzo, AHORA);
    expect(m.cobros).toHaveLength(1);
  });

  it("hace falta el @usuario y la cuenta activa", async () => {
    await expect(crearCobro({ ...ana, handle: null }, almuerzo, AHORA)).rejects.toThrow("Elige tu usuario");
    await expect(crearCobro({ ...ana, wallet: null }, almuerzo, AHORA)).rejects.toThrow("Activa tu cuenta");
  });

  it("no deja tener más de 20 abiertos a la vez", async () => {
    for (let i = 0; i < 20; i++) await crearCobro(ana, almuerzo, AHORA);
    await expect(crearCobro(ana, almuerzo, AHORA)).rejects.toThrow("20 cobros abiertos");
    // Los vencidos no cuentan.
    expect(await crearCobro(ana, almuerzo, new Date(AHORA.getTime() + 8 * 86_400_000))).toBeTruthy();
  });

  it("el máximo de abiertos es el que fijó el admin", async () => {
    m.maximo = 2;
    await crearCobro(ana, almuerzo, AHORA);
    await crearCobro(ana, almuerzo, AHORA);
    await expect(crearCobro(ana, almuerzo, AHORA)).rejects.toThrow("Tienes 2 cobros abiertos");
  });
});

describe("ver y listar", () => {
  it("cualquiera ve el cobro por su código, con su estado calculado", async () => {
    const { codigo } = await crearCobro(ana, almuerzo, AHORA);
    expect(await verCobro(codigo, AHORA)).toMatchObject({ estado: "abierto", cobrador: { nombre: "Ana Rojas", handle: "ana" } });
    expect((await verCobro(codigo, new Date(AHORA.getTime() + 8 * 86_400_000))).estado).toBe("vencido");
  });

  it("un código inválido o que no existe da el mismo error", async () => {
    await expect(verCobro("no-es-codigo")).rejects.toThrow("no existe");
    await expect(verCobro("Abcdefghij")).rejects.toThrow("no existe");
  });

  it("quien cobra ve los suyos y quién pagó", async () => {
    await crearCobro(ana, almuerzo, AHORA);
    m.cobros[0] = { ...m.cobros[0], status: "paid", transfer_id: "t9", paid_at: AHORA.toISOString() };
    await crearCobro(carlos, almuerzo, AHORA);
    const lista = await misCobros(ana, AHORA);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ estado: "pagado", pagadoPor: { handle: "carlos" } });
  });
});

describe("cancelar", () => {
  it("solo quien cobra y solo si está abierto", async () => {
    const { codigo } = await crearCobro(ana, almuerzo, AHORA);
    await expect(cancelarCobro(carlos, codigo)).rejects.toThrow("no existe");
    await cancelarCobro(ana, codigo);
    expect((await verCobro(codigo, AHORA)).estado).toBe("cancelado");
    await expect(cancelarCobro(ana, codigo)).rejects.toThrow("ya no está abierto");
  });
});

describe("pagar", () => {
  it("el destino, el monto fijo y la nota salen del cobro", async () => {
    const { codigo } = await crearCobro(ana, almuerzo, AHORA);
    await prepararPagoDeCobro(carlos, codigo, { stroops: 1n, clave: "k1" }, AHORA);
    expect(m.envios[0]).toEqual({ handle: "ana", stroops: 250_000_000n, nota: "Almuerzo del viernes", clave: "k1", cobroId: "c1" });
  });

  it("sin monto fijo usa el que elige quien paga, y lo exige", async () => {
    const { codigo } = await crearCobro(ana, { stroops: null, concepto: "Vaquita" }, AHORA);
    await expect(prepararPagoDeCobro(carlos, codigo, { stroops: null, clave: "k1" }, AHORA)).rejects.toThrow("cuánto");
    await prepararPagoDeCobro(carlos, codigo, { stroops: 5n, clave: "k1" }, AHORA);
    expect(m.envios[0]).toMatchObject({ stroops: 5n });
  });

  it.each([
    ["el propio", (c: Cobro) => c, ana, "tu propio cobro"],
    ["uno pagado", (c: Cobro) => ({ ...c, status: "paid" }), carlos, "ya fue pagado"],
    ["uno cancelado", (c: Cobro) => ({ ...c, status: "cancelled" }), carlos, "cancelado"],
    ["uno vencido", (c: Cobro) => ({ ...c, expires_at: AHORA.toISOString() }), carlos, "venció"],
  ])("no se paga %s", async (_, cambio, quien, mensaje) => {
    const { codigo } = await crearCobro(ana, almuerzo, AHORA);
    m.cobros[0] = cambio(m.cobros[0]);
    await expect(prepararPagoDeCobro(quien, codigo, { stroops: null, clave: "k1" }, AHORA)).rejects.toThrow(mensaje);
    expect(m.envios).toHaveLength(0);
  });
});
