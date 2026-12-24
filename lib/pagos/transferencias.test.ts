import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";

type Fila = { id: string; sender_id: string; client_key: string; status: string };
const inicial = () => ({
  filas: [] as Fila[],
  avisos: [] as unknown[],
  eventos: [] as unknown[],
  saldo: 1_000_000_000n as bigint | null,
  destinoActivo: true,
  estado: "pendiente",
  aceptada: true,
  enviadas: 0,
  n: 0,
});
const m = inicial();

vi.mock("@/lib/comun/api", () => ({
  ErrorApi: class extends Error {},
  auditar: async () => {},
  linkTx: (h: string) => `link/${h}`,
  notificar: async (...a: unknown[]) => { m.avisos.push(a); },
}));
vi.mock("@/lib/comun/eventos", () => ({ registrarEventos: async (e: unknown[]) => { m.eventos.push(...e); } }));
vi.mock("@/lib/cadena/remitente", () => ({ remitente: () => ({ enviar: async () => { m.enviadas++; return { ok: m.aceptada }; } }) }));
vi.mock("@/lib/cadena/pagos", () => ({
  saldoUsdcConfirmado: async (a: string) => (a === "GANA" ? m.saldo : m.destinoActivo ? 0n : null),
  construirPagoUsdc: async () => ({ xdr: `xdr${++m.n}`, hash: `h${m.n}`, vence: new Date() }),
  // Aquí el "XDR firmado" es directamente el hash de la transacción.
  validarPago: async (xdr: string) => xdr,
  hashDe: (tx: string) => tx,
  estadoEnRed: async () => m.estado,
}));
const PERSONAS: Record<string, { id: string; wallet: string | null }> = {
  ana: { id: "ana", wallet: "GANA" }, carlos: { id: "carlos", wallet: "GCARLOS" }, nuevo: { id: "nuevo", wallet: null },
};
vi.mock("@/lib/pagos/repositorio", () => ({
  buscarPorHandle: async (h: string) => (PERSONAS[h] ? { ...PERSONAS[h], handle: h, nombre: h } : null),
  porClave: async (u: string, k: string) => m.filas.find((f) => f.sender_id === u && f.client_key === k) ?? null,
  porId: async (u: string, id: string) => m.filas.find((f) => f.sender_id === u && f.id === id) ?? null,
  crear: async (f: Fila) => {
    const previo = m.filas.find((x) => x.sender_id === f.sender_id && x.client_key === f.client_key);
    if (previo) return previo;
    const fila = { ...f, id: `t${m.filas.length + 1}`, status: "pending", created_at: new Date().toISOString() };
    m.filas.push(fila);
    return fila;
  },
  perfilDe: async (id: string) => ({ nombre: id === "ana" ? "Ana Rojas" : id, handle: id }),
  cerrar: async (id: string, status: string) => {
    const f = m.filas.find((x) => x.id === id && x.status === "pending");
    if (f) f.status = status;
    return Boolean(f);
  },
}));

const { confirmarDesdeRed, consultarEnvio, enviar, prepararEnvio } = await import("@/lib/pagos/transferencias");
const ana = { id: "ana", handle: "ana", fullName: "Ana Rojas", wallet: "GANA" } as Usuario;
const datos = { handle: "carlos", stroops: 200_000_000n, nota: "materiales", clave: "k1" };
beforeEach(() => { Object.assign(m, inicial()); });

describe("preparar un envío", () => {
  it("repetir la clave, incluso a la vez, devuelve el mismo envío", async () => {
    const [a, b] = await Promise.all([prepararEnvio(ana, datos), prepararEnvio(ana, datos)]);
    const c = await prepararEnvio(ana, datos);
    expect(new Set([a.id, b.id, c.id]).size).toBe(1);
    expect(new Set([a.xdr, b.xdr, c.xdr]).size).toBe(1);
  });

  it("la misma clave con otros datos se rechaza", async () => {
    await prepararEnvio(ana, datos);
    await expect(prepararEnvio(ana, { ...datos, stroops: 1n })).rejects.toThrow("otro envío");
    await expect(prepararEnvio(ana, { ...datos, nota: "otra" })).rejects.toThrow("otro envío");
  });

  it.each([
    ["a uno mismo", { handle: "ana" }, {}, "ti mismo"],
    ["a quien no existe", { handle: "nadie" }, {}, "No encontramos"],
    ["a quien no terminó su cuenta", { handle: "nuevo" }, {}, "todavía no puede recibir"],
    ["a una cuenta sin activar", {}, { destinoActivo: false }, "todavía no puede recibir"],
    ["sin saldo suficiente", { stroops: 1_000_000_001n }, {}, "No tienes saldo"],
    ["con la cuenta propia sin activar", {}, { saldo: null }, "Activa tu cuenta"],
  ])("no se prepara %s", async (_, cambio, estado, mensaje) => {
    Object.assign(m, estado);
    await expect(prepararEnvio(ana, { ...datos, ...cambio })).rejects.toThrow(mensaje);
    expect(m.filas).toHaveLength(0);
  });
});

describe("enviar", () => {
  it("confirma una vez y avisa una vez, aunque se repita", async () => {
    const p = await prepararEnvio(ana, datos);
    const r = await enviar(ana, { id: p.id, signedXdr: "h1" });
    expect(r).toMatchObject({ estado: "confirmed", link: "link/h1" });
    expect(await enviar(ana, { id: p.id, signedXdr: "h1" })).toEqual(r);
    expect(m.enviadas).toBe(1);
    expect(m.avisos).toEqual([["carlos", "transfer_received", expect.objectContaining({ de: "Ana Rojas", handle: "ana", stroops: "200000000" })]]);
  });

  it("rechaza otra transacción aunque pague lo mismo", async () => {
    const p = await prepararEnvio(ana, datos);
    await expect(enviar(ana, { id: p.id, signedXdr: "h999" })).rejects.toThrow("no corresponde");
    expect(m.enviadas).toBe(0);
  });

  it("nadie envía ni consulta un envío ajeno", async () => {
    const p = await prepararEnvio(ana, datos);
    const rosa = { ...ana, id: "rosa" };
    await expect(enviar(rosa, { id: p.id, signedXdr: "h1" })).rejects.toThrow("no encontrado");
    await expect(consultarEnvio(rosa, p.id)).rejects.toThrow("no encontrado");
  });

  it("si la red no responde queda pendiente y luego se confirma sin pagar de nuevo", async () => {
    const p = await prepararEnvio(ana, datos);
    m.aceptada = false;
    expect((await enviar(ana, { id: p.id, signedXdr: "h1" })).estado).toBe("pending");
    m.estado = "confirmado";
    expect((await consultarEnvio(ana, p.id)).estado).toBe("confirmed");
    expect(m.enviadas).toBe(1);
    expect(m.avisos).toHaveLength(1);
  });

  it("un reenvío que la red rechaza por repetido no se marca como fallido", async () => {
    const p = await prepararEnvio(ana, datos);
    Object.assign(m, { aceptada: false, estado: "confirmado" });
    expect((await enviar(ana, { id: p.id, signedXdr: "h1" })).estado).toBe("confirmed");
  });

  it("solo da por fallido lo que la red asegura que no salió", async () => {
    const p = await prepararEnvio(ana, datos);
    m.estado = "desconocido";
    expect((await consultarEnvio(ana, p.id)).estado).toBe("pending");
    m.estado = "vencido";
    expect((await consultarEnvio(ana, p.id)).estado).toBe("failed");
    await expect(enviar(ana, { id: p.id, signedXdr: "h1" })).rejects.toThrow("no salió");
    expect(m.enviadas).toBe(0);
  });
});

describe("confirmación desde el lector de la red", () => {
  it("confirma un envío pendiente y avisa a quien recibe una sola vez", async () => {
    const p = await prepararEnvio(ana, datos);
    const fila = m.filas.find((f) => f.id === p.id)!;
    const [a, b] = await Promise.all([confirmarDesdeRed(fila as never), confirmarDesdeRed(fila as never)]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    expect(fila.status).toBe("confirmed");
    expect(m.avisos).toEqual([["carlos", "transfer_received", expect.objectContaining({ de: "Ana Rojas", handle: "ana" })]]);
    expect(m.eventos).toEqual([expect.objectContaining({ tipo: "envio_confirmado", clave: `envio:${p.id}` })]);
  });

  it("si la app ya lo confirmó, el lector no vuelve a avisar", async () => {
    const p = await prepararEnvio(ana, datos);
    await enviar(ana, { id: p.id, signedXdr: p.hash });
    expect(await confirmarDesdeRed(m.filas.find((f) => f.id === p.id) as never)).toBe(false);
    expect(m.avisos).toHaveLength(1);
  });
});
