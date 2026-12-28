import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const buscar = vi.fn();
const sugerir = vi.fn();
vi.mock("@/lib/pagos/repositorio", () => ({ buscarPorHandle: buscar, sugerirUsuarios: sugerir }));
const limitar = vi.fn();
vi.mock("@/lib/seguridad/limite", () => ({ limitarAuth: limitar }));

const { GET } = await import("@/app/api/usuarios/buscar/route");
const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA" };
const pedir = (q: string) => GET(new Request(`http://x/api/usuarios/buscar?${q}`));

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue(ana);
  limitar.mockResolvedValue(null);
});

it("con prefijo sugiere hasta 5 personas sin la propia cuenta, con su propio tope", async () => {
  sugerir.mockResolvedValue([{ handle: "luis_p", nombre: "Luis Pérez" }]);
  const res = await pedir("prefijo=%40Lu");
  expect(await res.json()).toEqual({ sugerencias: [{ handle: "luis_p", nombre: "Luis Pérez" }] });
  expect(sugerir).toHaveBeenCalledWith("lu", "ana", 5);
  expect(limitar).toHaveBeenCalledWith(expect.any(Request), "sugerir", "ana@example.test", 60);
});

it("un prefijo corto o con caracteres raros no consulta la base", async () => {
  for (const p of ["a", "a%25", "an%20b", ""]) {
    expect(await (await pedir(`prefijo=${p}`)).json()).toEqual({ sugerencias: [] });
  }
  expect(sugerir).not.toHaveBeenCalled();
});

it("la búsqueda exacta sigue igual y avisa si es la propia cuenta", async () => {
  buscar.mockResolvedValue({ id: "ana", handle: "ana", nombre: "Ana Rojas", wallet: "CANA" });
  expect(await (await pedir("handle=ana")).json()).toEqual({ usuario: { handle: "ana", nombre: "Ana Rojas", esTuyo: true } });
  buscar.mockResolvedValue(null);
  expect((await pedir("handle=nadie")).status).toBe(404);
});

it("respeta el límite de intentos", async () => {
  limitar.mockResolvedValue(Response.json({ error: "Demasiados intentos" }, { status: 429 }));
  expect((await pedir("prefijo=lu")).status).toBe(429);
  expect(sugerir).not.toHaveBeenCalled();
});
