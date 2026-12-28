import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const recientes = vi.fn();
vi.mock("@/lib/pagos/repositorio", () => ({ recientesDe: recientes }));

const { GET } = await import("@/app/api/pagos/recientes/route");
const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA" };

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue(ana);
});

it("devuelve hasta 8 personas de quien pregunta, sin guardar en caché", async () => {
  recientes.mockResolvedValue([{ handle: "luis", nombre: "Luis Pérez", ultimo: "2026-12-20T00:00:00Z" }]);
  const res = await GET();
  expect(res.status).toBe(200);
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await res.json()).toEqual({ personas: [{ handle: "luis", nombre: "Luis Pérez", ultimo: "2026-12-20T00:00:00Z" }] });
  expect(recientes).toHaveBeenCalledWith("ana", 8);
});

it("sin sesión no responde nada", async () => {
  sesion.mockResolvedValue(null);
  const res = await GET();
  expect(res.status).toBe(401);
  expect(recientes).not.toHaveBeenCalled();
});
