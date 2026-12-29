import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cadena/movimientos", () => ({ leerMovimientos: vi.fn() }));
vi.mock("@/lib/pagos/transferencias", () => ({ consultarEnvio: vi.fn() }));
const { rpc, desde } = vi.hoisted(() => ({ rpc: vi.fn(), desde: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ rpc, from: desde }) }));
vi.mock("@/lib/comun/api", () => ({
  ErrorApi: class extends Error {},
  linkTx: (h: string) => `https://explorador/tx/${h}`,
}));

const { listarMovimientos } = await import("@/lib/pagos/movimientos");
const ana = { id: "ana" } as Usuario;
const fila = (event_id: string, extra = {}) => ({
  event_id,
  direction: "in",
  counterparty: "GABC",
  amount_stroops: 100,
  tx_hash: `h${event_id}`,
  occurred_at: "2026-12-01T00:00:00Z",
  envio_nombre: null,
  envio_nota: null,
  hay_envio: false,
  es_apertura: false,
  es_cuota: false,
  garantia_tipo: null,
  ...extra,
});

beforeEach(() => {
  rpc.mockReset();
  desde.mockReset();
});

it("pide la página en un solo viaje y la arma con su contexto", async () => {
  rpc.mockResolvedValue({ data: [fila("3", { hay_envio: true, envio_nombre: "Carlos", envio_nota: "pasaje" }), fila("2", { direction: "out" })], error: null });
  const r = await listarMovimientos(ana, { limite: 20 });
  expect(rpc).toHaveBeenCalledWith("movimientos_de", { p_perfil: "ana", p_antes: null, p_limite: 20 });
  expect(desde).not.toHaveBeenCalled();
  expect(r.hayMas).toBe(false);
  expect(r.movimientos[0]).toMatchObject({ id: "3", titulo: "Carlos", nota: "pasaje", stroops: "100", link: "https://explorador/tx/h3" });
  expect(r.movimientos[1].stroops).toBe("-100");
});

it("con una fila de más avisa que hay otra página y no la muestra", async () => {
  rpc.mockResolvedValue({ data: [fila("3"), fila("2"), fila("1")], error: null });
  const r = await listarMovimientos(ana, { antesDe: "4", limite: 2 });
  expect(rpc).toHaveBeenCalledWith("movimientos_de", { p_perfil: "ana", p_antes: "4", p_limite: 2 });
  expect(r.hayMas).toBe(true);
  expect(r.movimientos.map((m) => m.id)).toEqual(["3", "2"]);
});

it("si la base falla, avisa sin inventar movimientos", async () => {
  rpc.mockResolvedValue({ data: null, error: { code: "57014", message: "timeout" } });
  await expect(listarMovimientos(ana)).rejects.toThrow(/No pudimos cargar tus movimientos/);
});

it("cada movimiento lleva su tipo para el ícono y el filtro de la pantalla", async () => {
  rpc.mockResolvedValue({ data: [fila("3", { hay_envio: true, envio_nombre: "Carlos" }), fila("2", { es_cuota: true, direction: "out" }), fila("1", { counterparty: null })], error: null });
  const r = await listarMovimientos(ana);
  expect(r.movimientos.map((m) => m.tipo)).toEqual(["envio_recibido", "cuota_pagada", "dinero_de_prueba"]);
});

it("pasa los filtros a la base y, con filtros, no cae a la lectura por partes", async () => {
  rpc.mockResolvedValue({ data: [], error: null });
  await listarMovimientos(ana, { filtros: { filtro: "salidas", q: "10", mes: "2026-12" } });
  expect(rpc).toHaveBeenCalledWith("movimientos_de", {
    p_perfil: "ana",
    p_antes: null,
    p_limite: 20,
    p_direccion: "out",
    p_texto: "10",
    p_monto: 100_000_000,
    p_desde: "2026-12-01T00:00:00-04:00",
    p_hasta: "2027-01-01T00:00:00-04:00",
  });
  rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "no existe" } });
  await expect(listarMovimientos(ana, { filtros: { filtro: "credito" } })).rejects.toThrow(/No pudimos cargar tus movimientos/);
  expect(desde).not.toHaveBeenCalled();
});

describe("cursor en los bordes", () => {
  it("movimientos del mismo segundo se ordenan y paginan por su id, sin repetir ni saltar", async () => {
    const mismo = { occurred_at: "2026-12-01T10:00:00Z" };
    rpc.mockResolvedValueOnce({ data: [fila("0005", mismo), fila("0004", mismo), fila("0003", mismo)], error: null });
    const p1 = await listarMovimientos(ana, { limite: 2 });
    expect(p1.movimientos.map((m) => m.id)).toEqual(["0005", "0004"]);
    expect(p1.hayMas).toBe(true);
    // La segunda página empieza justo después del último que se vio.
    rpc.mockResolvedValueOnce({ data: [fila("0003", mismo)], error: null });
    const p2 = await listarMovimientos(ana, { antesDe: p1.movimientos.at(-1)!.id, limite: 2 });
    expect(rpc).toHaveBeenLastCalledWith("movimientos_de", { p_perfil: "ana", p_antes: "0004", p_limite: 2 });
    expect(p2.movimientos.map((m) => m.id)).toEqual(["0003"]);
    expect(p2.hayMas).toBe(false);
  });

  it("una página exactamente llena no promete otra", async () => {
    rpc.mockResolvedValue({ data: [fila("2"), fila("1")], error: null });
    const r = await listarMovimientos(ana, { limite: 2 });
    expect(r.hayMas).toBe(false);
    expect(r.movimientos).toHaveLength(2);
  });

  it("después del último no hay nada y no se inventa otra página", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    expect(await listarMovimientos(ana, { antesDe: "0001" })).toEqual({ movimientos: [], hayMas: false });
  });
});

it("con filtros la consulta se mide como fase busqueda en Server-Timing", async () => {
  const { conTiempos, serverTiming } = await import("@/lib/comun/tiempos");
  rpc.mockImplementation(async () => {
    await new Promise((r) => setTimeout(r, 5));
    return { data: [], error: null };
  });
  const buscando = conTiempos(() => listarMovimientos(ana, { filtros: { q: "carlos" } }));
  await buscando.resultado;
  expect([...buscando.fases.keys()]).toEqual(["busqueda"]);
  expect(buscando.fases.get("busqueda")).toBeGreaterThan(0);
  expect(serverTiming(buscando.fases)).toMatch(/^busqueda;dur=\d+\.\d$/);
  const listando = conTiempos(() => listarMovimientos(ana));
  await listando.resultado;
  expect([...listando.fases.keys()]).toEqual(["base"]);
});
