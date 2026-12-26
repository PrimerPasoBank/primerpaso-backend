import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: async () => ({ id: "adm", role: "admin", esStaff: true }),
  revisarSesionStaff: () => ({ ok: true }),
}));
vi.mock("@/lib/cadena/soroban", () => ({ LOAN_ID: "CLOAN", aUsdc: Number, poolDisponible: async () => 0n }));
vi.mock("@/lib/cadena/stellar", () => ({ balanceUsdc: async () => 0n }));

const rpc = vi.fn();
const tablas: string[] = [];
const filas: Record<string, unknown[]> = {
  platform_revenue: [{ type: "interest", amount_usd: "10" }, { type: "late_fee", amount_usd: "2" }],
  loans: [{ status: "active", principal: "100", outstanding: "60" }, { status: "repaid", principal: "50", outstanding: "0" }],
};
function consulta(tabla: string) {
  tablas.push(tabla);
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit"]) q[m] = () => q;
  q.maybeSingle = async () => ({ data: null, error: null });
  q.then = (ok: (r: unknown) => unknown) => ok({ data: filas[tabla] ?? [], error: null });
  return q;
}
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ from: consulta, rpc }) }));

const { GET } = await import("@/app/api/admin/overview/route");

beforeEach(() => {
  rpc.mockReset();
  tablas.length = 0;
});

it("toma los totales de la base sin traer ingresos ni préstamos", async () => {
  const totales = {
    ingresos: { total: 12, interes: 10, originacion: 0, recargos: 2 },
    cartera: { activos: 1, pagados: 1, liquidados: 0, capitalPrestado: 150, saldoPorCobrar: 60 },
  };
  rpc.mockResolvedValue({ data: totales, error: null });
  const r = await (await GET()).json();
  expect(rpc).toHaveBeenCalledWith("resumen_cartera", { p_contrato: "CLOAN" });
  expect(r.cartera).toEqual(totales.cartera);
  expect(r.ingresos).toMatchObject(totales.ingresos);
  expect(tablas).not.toContain("platform_revenue");
  expect(tablas).not.toContain("loans");
});

it("si la base todavía no tiene la función, suma como antes", async () => {
  rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "no existe" } });
  const r = await (await GET()).json();
  expect(r.ingresos).toMatchObject({ total: 12, interes: 10, recargos: 2, originacion: 0 });
  expect(r.cartera).toEqual({ activos: 1, pagados: 1, liquidados: 0, capitalPrestado: 150, saldoPorCobrar: 60 });
});

it("otro error de la base responde 500 sin mostrar el detalle", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "relation secreta" } });
  const res = await GET();
  expect(res.status).toBe(500);
  expect(JSON.stringify(await res.json())).not.toContain("secreta");
});
