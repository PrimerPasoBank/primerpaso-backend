import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const rechazar = vi.fn();
vi.mock("@/lib/modulos/familia/aplicacion/pedidos", () => ({ rechazarPedido: rechazar }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({}) }));

const { POST } = await import("@/app/api/familia/pedidos/[codigo]/rechazar/route");
const params = { params: Promise.resolve({ codigo: "Abcdefgh23" }) };
const pedido = (body?: unknown) =>
  new Request("http://x/api/familia/pedidos/Abcdefgh23/rechazar", { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
const ana = { id: "u1", handle: "ana", role: "personal", esStaff: false, wallet: "Cana", kycStatus: "approved" };

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue(ana);
  rechazar.mockResolvedValue(undefined);
});

it("rechaza con el motivo que se mande", async () => {
  const res = await POST(pedido({ motivo: "Ya te pagué en efectivo" }), params);
  expect(res.status).toBe(200);
  expect(rechazar).toHaveBeenCalledWith(ana, "Abcdefgh23", "Ya te pagué en efectivo");
});

it("sin cuerpo o sin motivo, rechaza sin motivo (como antes)", async () => {
  await POST(pedido(), params);
  await POST(pedido({}), params);
  expect(rechazar).toHaveBeenNthCalledWith(1, ana, "Abcdefgh23", undefined);
  expect(rechazar).toHaveBeenNthCalledWith(2, ana, "Abcdefgh23", undefined);
});

it("un motivo de más de 140 caracteres se rechaza con un mensaje", async () => {
  const res = await POST(pedido({ motivo: "x".repeat(141) }), params);
  expect(res.status).toBe(400);
  expect((await res.json()).error).toMatch(/140/);
  expect(rechazar).not.toHaveBeenCalled();
});
