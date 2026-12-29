import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const m = vi.hoisted(() => ({ listar: vi.fn(), limite: vi.fn(async (): Promise<Response | null> => null) }));
vi.mock("@/lib/pagos/movimientos", () => ({ listarMovimientos: m.listar }));
vi.mock("@/lib/seguridad/limite", () => ({ limitarAuth: m.limite }));

const { GET } = await import("@/app/api/movimientos/exportar/route");
const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA" };
const pedir = (q = "?mes=2026-12") => GET(new Request(`http://x/api/movimientos/exportar${q}`));
const mov = (id: number) => ({ id: String(id).padStart(4, "0"), tipo: "externo_recibido", titulo: "Dinero recibido", nota: null, stroops: "10000000", fecha: "2026-12-10T12:00:00Z" });
const paginas = (total: number, hayMasAlFinal = false) => {
  let dado = 0;
  m.listar.mockImplementation(async (_u: unknown, { limite }: { limite: number }) => {
    const n = Math.min(limite, total - dado);
    const movimientos = Array.from({ length: n }, (_, i) => mov(total - dado - i));
    dado += n;
    return { movimientos, hayMas: dado < total || hayMasAlFinal };
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue(ana);
  m.limite.mockResolvedValue(null);
});

it("descarga el mes como CSV, recorriendo las páginas con el cursor", async () => {
  paginas(150);
  const res = await pedir();
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
  expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="primerpaso-movimientos-2026-12.csv"');
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(res.headers.get("X-Filas")).toBe("150");
  expect(res.headers.get("X-Recortado")).toBeNull();
  expect(m.listar).toHaveBeenCalledTimes(2);
  expect(m.listar).toHaveBeenNthCalledWith(1, ana, { antesDe: undefined, limite: 100, filtros: { mes: "2026-12" } });
  expect(m.listar).toHaveBeenNthCalledWith(2, ana, { antesDe: "0051", limite: 100, filtros: { mes: "2026-12" } });
  const texto = await res.text();
  expect(texto.split("\r\n").filter(Boolean)).toHaveLength(151);
});

it("no lee más de 1000 filas y avisa que el archivo quedó recortado", async () => {
  paginas(1000, true);
  const res = await pedir();
  expect(m.listar).toHaveBeenCalledTimes(10);
  expect(res.headers.get("X-Filas")).toBe("1000");
  expect(res.headers.get("X-Recortado")).toBe("true");
});

it("respeta el límite por minuto antes de leer la base", async () => {
  m.limite.mockResolvedValue(Response.json({ error: "Demasiados intentos" }, { status: 429 }));
  expect((await pedir()).status).toBe(429);
  expect(m.limite).toHaveBeenCalledWith(expect.any(Request), "exportar-movimientos", "ana@example.test");
  expect(m.listar).not.toHaveBeenCalled();
});

it("un mes inválido es 400 y sin sesión es 401", async () => {
  expect((await pedir("?mes=2026-1")).status).toBe(400);
  sesion.mockResolvedValue(null);
  expect((await pedir()).status).toBe(401);
  expect(m.listar).not.toHaveBeenCalled();
});
