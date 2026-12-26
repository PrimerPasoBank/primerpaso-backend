import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const subir = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ storage: { from: () => ({ upload: subir }) } }) }));

const { POST } = await import("@/app/api/kyc/route");
const pedido = (headers: Record<string, string>) =>
  new Request("http://x/api/kyc", { method: "POST", headers, body: "x" });

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue({ id: "ana", email: "ana@example.test", kycStatus: null });
});

it("rechaza con 413 un formulario más pesado que dos archivos de 5 MB, sin leerlo", async () => {
  const res = await POST(pedido({ "content-length": String(11 * 1024 * 1024) }));
  expect(res.status).toBe(413);
  expect((await res.json()).error).toMatch(/5 MB/);
  expect(subir).not.toHaveBeenCalled();
});

it("pide el largo del formulario", async () => {
  expect((await POST(pedido({}))).status).toBe(411);
});

it("sin sesión responde 401 antes de mirar el cuerpo", async () => {
  sesion.mockResolvedValue(null);
  expect((await POST(pedido({ "content-length": String(11 * 1024 * 1024) }))).status).toBe(401);
});
