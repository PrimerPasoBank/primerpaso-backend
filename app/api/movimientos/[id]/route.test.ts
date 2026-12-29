import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ rpc }) }));

const { GET } = await import("@/app/api/movimientos/[id]/route");
const ID = "0000000000000000001-0000000001";
const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA" };
const pedir = (id = ID) => GET(new Request(`http://x/api/movimientos/${id}`), { params: Promise.resolve({ id }) });
const fila = {
  event_id: ID, direction: "in", counterparty: "GABCDEFGHIJKLMNOPQR", amount_stroops: 100, tx_hash: "ab12cd34", occurred_at: "2026-12-28T15:00:00Z",
  envio_id: null, envio_nombre: null, envio_handle: null, envio_nota: null, hay_envio: false, es_apertura: false, es_cuota: false, garantia_tipo: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue(ana);
});

it("la dueña ve su movimiento, sin caché compartida", async () => {
  rpc.mockResolvedValue({ data: [fila], error: null });
  const res = await pedir();
  expect(res.status).toBe(200);
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(rpc).toHaveBeenCalledWith("movimiento_detalle", { p_perfil: "ana", p_evento: ID });
  expect((await res.json()).movimiento).toMatchObject({ id: ID, tipo: "externo_recibido" });
});

it("el movimiento de otra persona da el mismo 404 que uno que no existe", async () => {
  // La función filtra por perfil: para otro usuario no hay fila.
  rpc.mockResolvedValue({ data: [], error: null });
  const ajeno = await pedir();
  expect(ajeno.status).toBe(404);
  expect(rpc).toHaveBeenCalledWith("movimiento_detalle", { p_perfil: "ana", p_evento: ID });
  const inexistente = await pedir("9999999999999999999-9999999999");
  expect(inexistente.status).toBe(404);
  expect(await ajeno.json()).toEqual(await inexistente.json());
});

it("un id con otro formato da 404 sin consultar la base", async () => {
  for (const id of ["1 or 1=1", "abc", "../pagos"]) expect((await pedir(id)).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});

it("sin sesión responde 401 sin consultar", async () => {
  sesion.mockResolvedValue(null);
  expect((await pedir()).status).toBe(401);
  expect(rpc).not.toHaveBeenCalled();
});

it("si la base falla responde 503, no 404", async () => {
  rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
  expect((await pedir()).status).toBe(503);
});
