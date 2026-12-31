import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";
import type { Cobro } from "@/lib/modulos/cobros/dominio/cobro";

const AHORA = new Date("2026-12-01T12:00:00Z");
const inicial = () => ({
  cobros: [] as Cobro[],
  avisos: [] as [string, string, unknown][],
  miembros: ["ana", "carlos"],
  limites: {} as Record<string, number>,
  busquedas: [] as string[][],
});
const m = inicial();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/comun/api", () => ({
  ErrorApi: class extends Error {},
  notificar: async (id: string, tipo: string, datos: unknown) => {
    m.avisos.push([id, tipo, datos]);
  },
}));
vi.mock("@/lib/pagos/repositorio", () => ({
  buscarPorHandle: async (h: string) => (h === "nadie" ? null : { id: h, handle: h, nombre: h, wallet: `C${h}` }),
}));
vi.mock("@/lib/modulos/cobros/adaptadores/repositorio", () => ({
  insertar: async (f: Cobro) => {
    const c = { ...f, id: `c${m.cobros.length + 1}`, status: "open", transfer_id: null, paid_at: null, created_at: AHORA.toISOString() } as Cobro;
    m.cobros.push(c);
    return c;
  },
  porCodigo: async (code: string) => m.cobros.find((c) => c.code === code) ?? null,
}));
vi.mock("@/lib/modulos/familia/adaptadores/repositorio", () => ({
  familiaDe: async (id: string) => (m.miembros.includes(id) ? { id: "f1", nombre: "Rojas", creada: "" } : null),
  miembrosDe: async () =>
    m.miembros.map((id) => ({
      profile_id: id,
      role: id === "ana" ? "owner" : "member",
      status: "active",
      joined_at: "",
      created_at: "",
      monthly_limit_stroops: m.limites[id] ?? null,
    })),
  pedidoDelMes: async (id: string) =>
    m.cobros.filter((c) => c.collector_id === id && ["open", "paid"].includes(c.status)).reduce((s, c) => s + (c.amount_stroops ?? 0), 0),
  pedidosAbiertos: async (id: string) => m.cobros.filter((c) => c.collector_id === id && c.status === "open").length,
  pedidosPara: async (id: string) => m.cobros.filter((c) => c.payer_id === id),
  pedidosDe: async (id: string) => m.cobros.filter((c) => c.collector_id === id),
  perfiles: async (ids: string[]) => {
    m.busquedas.push(ids);
    return new Map(ids.map((id) => [id, { id, nombre: id.toUpperCase(), handle: id }]));
  },
  rechazar: async (id: string, pagador: string, motivo: string | null) => {
    const c = m.cobros.find((x) => x.id === id && x.payer_id === pagador && x.status === "open");
    if (c) Object.assign(c, { status: "declined", decline_reason: motivo });
    return Boolean(c);
  },
}));

const { misPedidos, pedidosPorPagar, pedirDinero, rechazarPedido } = await import("@/lib/modulos/familia/aplicacion/pedidos");
const u = (id: string) => ({ id, handle: id, fullName: id, wallet: `C${id}` }) as Usuario;
const [ana, carlos, luis] = ["ana", "carlos", "luis"].map(u);
const pasaje = { handle: "ana", stroops: 500_000_000n, concepto: "Pasaje a Cochabamba" };
beforeEach(() => {
  Object.assign(m, inicial());
});

describe("pedir dinero", () => {
  it("crea un cobro dirigido con monto y avisa a quien debe pagar", async () => {
    const p = await pedirDinero(carlos, pasaje, AHORA);
    expect(p).toMatchObject({ concepto: "Pasaje a Cochabamba", stroops: "500000000", estado: "abierto", de: { handle: "carlos" }, para: { handle: "ana" } });
    expect(m.cobros[0]).toMatchObject({ collector_id: "carlos", payer_id: "ana", amount_stroops: 500_000_000 });
    expect(m.avisos).toEqual([["ana", "money_requested", { codigo: p.codigo, stroops: "500000000", concepto: "Pasaje a Cochabamba", por: "carlos", nombre: "carlos" }]]);
  });

  it("solo a alguien de la familia y con la cuenta activa", async () => {
    await expect(pedirDinero(carlos, { ...pasaje, handle: "luis" }, AHORA)).rejects.toThrow(/alguien de tu familia/);
    await expect(pedirDinero(luis, pasaje, AHORA)).rejects.toThrow("Crea tu familia para pedir dinero");
    await expect(pedirDinero(carlos, { ...pasaje, handle: "nadie" }, AHORA)).rejects.toThrow("No encontramos ese usuario");
    await expect(pedirDinero({ ...carlos, wallet: null } as Usuario, pasaje, AHORA)).rejects.toThrow(/Activa tu cuenta/);
  });

  it("no más de 10 pedidos abiertos a la vez", async () => {
    for (let i = 0; i < 10; i++) await pedirDinero(carlos, pasaje, AHORA);
    await expect(pedirDinero(carlos, pasaje, AHORA)).rejects.toThrow(/10 pedidos abiertos/);
  });
});

describe("límite mensual", () => {
  it("un pedido que pasa el límite del miembro se frena; uno que entra, no", async () => {
    m.limites.carlos = 600_000_000; // $ 60
    await pedirDinero(carlos, pasaje, AHORA); // $ 50
    await expect(pedirDinero(carlos, { ...pasaje, stroops: 200_000_000n }, AHORA)).rejects.toThrow(
      "Tu familia te puso un límite de $ 60,00 al mes para pedir. Este mes te quedan $ 10,00",
    );
    await pedirDinero(carlos, { ...pasaje, stroops: 100_000_000n }, AHORA); // justo $ 60
    expect(m.cobros).toHaveLength(2);
  });

  it("un pedido rechazado no gasta el límite", async () => {
    m.limites.carlos = 500_000_000;
    const p = await pedirDinero(carlos, pasaje, AHORA);
    await rechazarPedido(ana, p.codigo);
    await pedirDinero(carlos, pasaje, AHORA);
    expect(m.cobros.filter((c) => c.status === "open")).toHaveLength(1);
  });

  it("sin límite no se consulta lo pedido en el mes", async () => {
    await pedirDinero(ana, { ...pasaje, handle: "carlos", stroops: 90_000_000_000n }, AHORA);
    expect(m.cobros).toHaveLength(1);
  });
});

describe("ver y rechazar", () => {
  it("cada uno ve lo que recibió y lo que pidió", async () => {
    await pedirDinero(carlos, pasaje, AHORA);
    expect((await misPedidos(ana, AHORA)).recibidos).toHaveLength(1);
    expect((await misPedidos(ana, AHORA)).enviados).toHaveLength(0);
    expect((await misPedidos(carlos, AHORA)).enviados[0]).toMatchObject({ para: { nombre: "ANA" } });
  });

  it("solo quien debe pagar rechaza, una vez, y avisa a quien pidió", async () => {
    const p = await pedirDinero(carlos, pasaje, AHORA);
    m.avisos = [];
    await expect(rechazarPedido(carlos, p.codigo)).rejects.toThrow("Este pedido no existe");
    await rechazarPedido(ana, p.codigo);
    expect((await misPedidos(ana, AHORA)).recibidos[0].estado).toBe("rechazado");
    expect(m.avisos).toEqual([["carlos", "money_request_declined", { codigo: p.codigo, concepto: "Pasaje a Cochabamba", por: "ana", nombre: "ana", motivo: null }]]);
    await expect(rechazarPedido(ana, p.codigo)).rejects.toThrow("Este pedido ya fue pagado o cancelado");
  });

  it("el motivo, si lo hay, llega limpio a quien pidió y se ve en el pedido", async () => {
    const p = await pedirDinero(carlos, pasaje, AHORA);
    m.avisos = [];
    await rechazarPedido(ana, p.codigo, "  Ya te   pagué en efectivo ");
    expect(m.avisos[0][2]).toMatchObject({ motivo: "Ya te pagué en efectivo" });
    expect((await misPedidos(carlos, AHORA)).enviados[0]).toMatchObject({ estado: "rechazado", motivo: "Ya te pagué en efectivo" });
    const otro = await pedirDinero(carlos, pasaje, AHORA);
    await rechazarPedido(ana, otro.codigo, "   ");
    expect((await misPedidos(carlos, AHORA)).enviados.find((x) => x.codigo === otro.codigo)?.motivo).toBeNull();
  });

  it("usa los nombres que llegan con cada pedido y no los busca aparte", async () => {
    await pedirDinero(carlos, pasaje, AHORA);
    const c = m.cobros[m.cobros.length - 1] as Cobro & { de?: unknown; para?: unknown };
    c.de = { id: "carlos", nombre: "Carlos Mamani", handle: "carlos" };
    c.para = { id: "ana", nombre: "Ana Rojas", handle: "ana" };
    m.busquedas = [];
    const r = await misPedidos(ana, AHORA);
    expect(r.recibidos.at(-1)).toMatchObject({ de: { nombre: "Carlos Mamani" }, para: { nombre: "Ana Rojas" } });
    expect(m.busquedas).toEqual([]);
  });
});

describe("pendientes del Inicio", () => {
  it("muestra solo lo que le pidieron a esa persona y sigue abierto", async () => {
    m.miembros = ["ana", "carlos", "luis"];
    await pedirDinero(carlos, pasaje, AHORA);
    await pedirDinero(luis, { ...pasaje, handle: "carlos", concepto: "Libros" }, AHORA);
    const rechazado = await pedirDinero(luis, { ...pasaje, concepto: "Cine" }, AHORA);
    await rechazarPedido(ana, rechazado.codigo);

    const deAna = await pedidosPorPagar(ana, AHORA);
    expect(deAna.map((p) => p.concepto)).toEqual(["Pasaje a Cochabamba"]);
    expect(deAna[0].de.handle).toBe("carlos");
    // Lo que Luis le pidió a Carlos es entre ellos: Ana, aunque sea de la familia, no lo ve.
    expect(JSON.stringify(deAna)).not.toContain("Libros");
  });

  it("los vencidos dejan de ser pendientes", async () => {
    await pedirDinero(carlos, { ...pasaje, dias: 1 }, AHORA);
    expect(await pedidosPorPagar(ana, new Date(AHORA.getTime() + 2 * 86_400_000))).toEqual([]);
  });
});
