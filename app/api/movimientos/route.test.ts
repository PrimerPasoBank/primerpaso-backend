import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const m = vi.hoisted(() => ({ lector: false, actualizar: vi.fn(async () => {}), listar: vi.fn(async () => ({ movimientos: [], hayMas: false })) }));
vi.mock("@/lib/pagos/movimientos", () => ({ lectorActivo: () => m.lector, actualizarCuenta: m.actualizar, listarMovimientos: m.listar }));

const { GET } = await import("@/app/api/movimientos/route");
const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA" };
const pedir = (q = "") => GET(new Request(`http://x/api/movimientos${q}`));

beforeEach(() => {
  vi.clearAllMocks();
  m.lector = false;
  sesion.mockResolvedValue(ana);
});

it("la primera página pone al día la cuenta antes de listar", async () => {
  expect((await pedir()).status).toBe(200);
  expect(m.actualizar).toHaveBeenCalledWith(ana);
  expect(m.listar).toHaveBeenCalledWith(ana, { antesDe: undefined });
});

it("las páginas siguientes solo listan", async () => {
  const cursor = "0000000000000000001-0000000001";
  await pedir(`?antesDe=${cursor}`);
  expect(m.actualizar).not.toHaveBeenCalled();
  expect(m.listar).toHaveBeenCalledWith(ana, { antesDe: cursor });
});

it("con el lector activo, pone al día y lista a la vez", async () => {
  m.lector = true;
  let liberar: () => void = () => {};
  m.actualizar.mockImplementationOnce(() => new Promise<void>((ok) => (liberar = ok)));
  const res = pedir();
  await new Promise((r) => setTimeout(r, 10));
  expect(m.listar).toHaveBeenCalled();
  liberar();
  expect((await res).status).toBe(200);
});

it("un cursor raro no llega a la base", async () => {
  expect((await pedir("?antesDe=1%20or%201=1")).status).toBe(400);
  expect(m.listar).not.toHaveBeenCalled();
});

it("pasa los filtros validados a la lista", async () => {
  await pedir("?filtro=salidas&q=%20carlos%20&mes=2026-12");
  expect(m.listar).toHaveBeenCalledWith(ana, { antesDe: undefined, filtros: { filtro: "salidas", q: "carlos", mes: "2026-12" } });
});

it("los filtros viajan también en las páginas siguientes", async () => {
  const cursor = "0000000000000000001-0000000001";
  await pedir(`?antesDe=${cursor}&filtro=credito`);
  expect(m.listar).toHaveBeenCalledWith(ana, { antesDe: cursor, filtros: { filtro: "credito" } });
});

it("un filtro, mes o búsqueda fuera de lo esperado responde 400 y no consulta", async () => {
  for (const q of ["?filtro=todo", "?mes=2026-13", `?q=${"x".repeat(41)}`]) {
    const res = await pedir(q);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBeTruthy();
  }
  expect(m.listar).not.toHaveBeenCalled();
});
