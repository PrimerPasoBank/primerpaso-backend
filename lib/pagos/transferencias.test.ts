import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";

type Fila = { id: string; sender_id: string; client_key: string; status: string; tx_hash?: string | null; func_xdr?: string | null };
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
  // Cuenta con passkey
  kind: "clasica" as "clasica" | "contrato",
  salida: null as { tx_hash: string } | null,
  firmaValida: true,
  vence: new Date(Date.now() + 60_000),
  // Límite de 24 h
  enviado24h: 0n,
  limiteUsd: 1000 as number | string,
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
  rosa: { id: "rosa", wallet: "CROSA" },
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
  walletDe: async () =>
    m.kind === "contrato"
      ? { address: "GANA", kind: "contrato", credential_id: "Y3JlZGVuY2lhbA", public_key: "04" + "ab".repeat(64) }
      : { address: "GANA", kind: "clasica", credential_id: null, public_key: null },
  guardarHash: async (id: string, hash: string) => {
    const f = m.filas.find((x) => x.id === id && x.status === "pending");
    if (f) f.tx_hash = hash;
  },
  salidaDe: async () => m.salida,
  enviadoDesde: async () => m.enviado24h,
  cerrar: async (id: string, status: string) => {
    const f = m.filas.find((x) => x.id === id && x.status === "pending");
    if (f) f.status = status;
    return Boolean(f);
  },
}));

vi.mock("@/lib/modulos/credito/adaptadores/ajustes", () => ({ ajustes: async () => ({ limite_diario_envio_usd: m.limiteUsd }) }));

const DESAFIO = "desafio-del-envio-1234";
class ErrorDeRed extends Error {}
vi.mock("@/lib/modulos/cuenta/config", () => ({ configCuenta: () => ({ origenes: ["http://localhost:3000"], rpId: "localhost" }) }));
vi.mock("@/lib/modulos/cuenta/dominio/envio", async () => {
  const real = await vi.importActual<typeof import("@/lib/modulos/cuenta/dominio/envio")>("@/lib/modulos/cuenta/dominio/envio");
  return { ...real, venceEnvio: () => m.vence };
});
vi.mock("@/lib/modulos/cuenta/adaptadores/red", () => ({
  ErrorDeRed,
  prepararEnvio: async () => ({ func: "F", auth: "A", vence: 100, desafio: DESAFIO }),
  nonceDe: () => `n${++m.n}`,
  desafioDe: () => DESAFIO,
  enviarFirmado: async (_p: unknown, _l: unknown, _a: unknown, antes: (h: string) => Promise<void>) => {
    if (!m.firmaValida) throw new ErrorDeRed("firma");
    await antes(`hp${m.n}`);
    m.enviadas++;
    return { ok: m.aceptada, hash: `hp${m.n}` };
  },
}));

const { confirmarDesdeRed, consultarEnvio, enviar, enviarConPasskey, prepararEnvio } = await import("@/lib/pagos/transferencias");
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
    await expect(prepararEnvio(ana, { ...datos, cobroId: "c1" })).rejects.toThrow("otro envío");
  });

  it("el envío que paga un cobro queda asociado a él", async () => {
    await prepararEnvio(ana, { ...datos, cobroId: "c1" });
    expect(m.filas[0]).toMatchObject({ payment_request_id: "c1" });
    await prepararEnvio(ana, { ...datos, clave: "k2" });
    expect(m.filas[1]).toMatchObject({ payment_request_id: null });
  });

  it.each([
    ["a uno mismo", { handle: "ana" }, {}, "ti mismo"],
    ["a quien no existe", { handle: "nadie" }, {}, "No encontramos"],
    ["a quien no terminó su cuenta", { handle: "nuevo" }, {}, "todavía no puede recibir"],
    ["a una cuenta sin activar", {}, { destinoActivo: false }, "todavía no puede recibir"],
    ["sin saldo suficiente", { stroops: 1_000_000_001n }, {}, "Tu saldo no alcanza para este envío: te faltan $ 0,01"],
    ["con la cuenta propia sin activar", {}, { saldo: null }, "Activa tu cuenta"],
    ["si pasa el límite de 24 horas", {}, { enviado24h: 9_900_000_000n }, "Hoy te quedan $ 10,00"],
    ["si ya llegó al límite de 24 horas", {}, { enviado24h: 10_000_000_000n, limiteUsd: "1000.00" }, "Podrás enviar de nuevo mañana"],
  ])("no se prepara %s", async (_, cambio, estado, mensaje) => {
    Object.assign(m, estado);
    await expect(prepararEnvio(ana, { ...datos, ...cambio })).rejects.toThrow(mensaje);
    expect(m.filas).toHaveLength(0);
  });
});

describe("límite de 24 horas", () => {
  it("deja enviar justo hasta el límite configurado", async () => {
    Object.assign(m, { enviado24h: 9_800_000_000n });
    await expect(prepararEnvio(ana, datos)).resolves.toMatchObject({ estado: "pending" });
  });

  it("reintentar un envío ya preparado no vuelve a contar contra el límite", async () => {
    const p = await prepararEnvio(ana, datos);
    Object.assign(m, { enviado24h: 10_000_000_000n });
    expect((await prepararEnvio(ana, datos)).id).toBe(p.id);
  });
});

describe("enviar", () => {
  it("doble clic: dos confirmaciones a la vez dejan un solo envío confirmado y un solo aviso", async () => {
    const p = await prepararEnvio(ana, datos);
    const [a, b] = await Promise.all([enviar(ana, { id: p.id, signedXdr: "h1" }), enviar(ana, { id: p.id, signedXdr: "h1" })]);
    expect(a).toEqual(b);
    expect(a.estado).toBe("confirmed");
    expect(m.filas.filter((f) => f.status === "confirmed")).toHaveLength(1);
    expect(m.avisos).toHaveLength(1);
    expect(m.eventos).toHaveLength(1);
  });

  it("confirma una vez y avisa una vez, aunque se repita", async () => {
    const p = await prepararEnvio(ana, datos);
    const r = await enviar(ana, { id: p.id, signedXdr: "h1" });
    expect(r).toMatchObject({ estado: "confirmed", link: "link/h1" });
    expect(await enviar(ana, { id: p.id, signedXdr: "h1" })).toEqual(r);
    expect(m.enviadas).toBe(1);
    expect(m.avisos).toEqual([["carlos", "transfer_received", expect.objectContaining({ de: "Ana Rojas", handle: "ana", stroops: "200000000", nota: "materiales" })]]);
  });

  it("si el envío paga un cobro, a quien cobra le avisa que le pagaron ese cobro", async () => {
    const p = await prepararEnvio(ana, { ...datos, cobroId: "c1" });
    await enviar(ana, { id: p.id, signedXdr: "h1" });
    expect(m.avisos).toEqual([
      ["carlos", "request_paid", expect.objectContaining({ de: "Ana Rojas", handle: "ana", stroops: "200000000", concepto: "materiales" })],
    ]);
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
    await enviar(ana, { id: p.id, signedXdr: p.hash! });
    expect(await confirmarDesdeRed(m.filas.find((f) => f.id === p.id) as never)).toBe(false);
    expect(m.avisos).toHaveLength(1);
  });
});

describe("cuenta clásica hacia una cuenta con passkey", () => {
  it("explica que hace falta la cuenta nueva en lugar de armar un pago imposible", async () => {
    await expect(prepararEnvio(ana, { ...datos, handle: "rosa" })).rejects.toThrow(/cuenta nueva/);
    expect(m.filas).toHaveLength(0);
  });
});

describe("envíos desde una cuenta con passkey", () => {
  const asercion = (challenge = DESAFIO, origin = "http://localhost:3000") => ({
    authenticatorData: Buffer.from("datos"),
    clientDataJSON: Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin })),
    signature: Buffer.from("firma"),
  });
  beforeEach(() => { m.kind = "contrato"; });

  it("prepara la autorización y pide la firma de la passkey, sin transacción para firmar", async () => {
    const p = await prepararEnvio(ana, datos);
    expect(p.xdr).toBeUndefined();
    expect(p.passkey).toEqual({ desafio: DESAFIO, credencialId: "Y3JlZGVuY2lhbA", rpId: "localhost" });
    expect(p.hash).toBeUndefined();
    expect(m.filas[0]).toMatchObject({ func_xdr: "F", auth_xdr: "A", auth_expiration_ledger: 100 });
  });

  it("repetir la preparación devuelve el mismo envío y el mismo desafío", async () => {
    const a = await prepararEnvio(ana, datos);
    const b = await prepararEnvio(ana, datos);
    expect(b.id).toBe(a.id);
    expect(b.passkey?.desafio).toBe(a.passkey?.desafio);
    expect(m.filas).toHaveLength(1);
  });

  it("envía con la firma y confirma, guardando el hash antes de enviar", async () => {
    const p = await prepararEnvio(ana, datos);
    const r = await enviarConPasskey(ana, p.id, asercion());
    expect(r.estado).toBe("confirmed");
    expect(m.filas[0].tx_hash).toMatch(/^hp/);
    expect(m.avisos).toHaveLength(1);
  });

  it("rechaza la firma de otro desafío o desde otro sitio sin enviar nada", async () => {
    const p = await prepararEnvio(ana, datos);
    await expect(enviarConPasskey(ana, p.id, asercion("otro-desafio-12345678"))).rejects.toThrow(/no corresponde/);
    await expect(enviarConPasskey(ana, p.id, asercion(DESAFIO, "https://malo.com"))).rejects.toThrow(/no permitido/);
    expect(m.enviadas).toBe(0);
  });

  it("si la red rechaza la firma y nunca salió, lo dice sin marcarlo fallido", async () => {
    const p = await prepararEnvio(ana, datos);
    m.firmaValida = false;
    await expect(enviarConPasskey(ana, p.id, asercion())).rejects.toThrow(/validar tu firma/);
    expect(m.filas[0].status).toBe("pending");
  });

  it("puede enviar a otra cuenta con passkey", async () => {
    const p = await prepararEnvio(ana, { ...datos, handle: "rosa" });
    expect(p.passkey?.desafio).toBe(DESAFIO);
  });

  it("no acepta la confirmación de una cuenta clásica", async () => {
    const p = await prepararEnvio(ana, datos);
    await expect(enviar(ana, { id: p.id, signedXdr: "x" })).rejects.toThrow(/passkey/);
  });

  it("al consultar: con la salida vista queda confirmado con su hash", async () => {
    const p = await prepararEnvio(ana, datos);
    m.salida = { tx_hash: "hash-del-lector" };
    const r = await consultarEnvio(ana, p.id);
    expect(r).toMatchObject({ estado: "confirmed", hash: "hash-del-lector" });
    expect(m.filas[0].tx_hash).toBe("hash-del-lector");
  });

  it("al consultar: con la firma vencida y sin salida, no salió", async () => {
    m.vence = new Date(Date.now() - 1);
    const p = await prepararEnvio(ana, datos);
    expect((await consultarEnvio(ana, p.id)).estado).toBe("failed");
  });
});
