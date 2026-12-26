import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
  revisarSesionStaff: () => ({ ok: true }),
}));
const cotizarPago = vi.fn(async () => null);
vi.mock("@/lib/cadena/soroban", () => ({ LOAN_ID: "CLOAN", aUsdc: Number, cotizarPago, leerPrestamo: vi.fn() }));

/** Registra cada llamada de la consulta y responde con las filas de su tabla. */
const llamadas: { tabla: string; metodo: string; args: unknown[] }[] = [];
const filas: Record<string, unknown[]> = {};
function consulta(tabla: string) {
  const q: Record<string, unknown> = {};
  for (const metodo of ["select", "eq", "or", "order", "limit", "in"]) {
    q[metodo] = (...args: unknown[]) => {
      llamadas.push({ tabla, metodo, args });
      return q;
    };
  }
  q.then = (ok: (r: unknown) => unknown) => ok({ data: filas[tabla] ?? [], error: null });
  return q;
}
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ from: consulta }) }));

const { GET } = await import("@/app/api/loans/status/route");
const limites = (tabla: string) => llamadas.filter((l) => l.tabla === tabla && l.metodo === "limit").map((l) => l.args[0]);

beforeEach(() => {
  llamadas.length = 0;
  for (const k of Object.keys(filas)) delete filas[k];
  cotizarPago.mockClear();
});

it("la lista del equipo trae como mucho 50 préstamos", async () => {
  sesion.mockResolvedValue({ id: "op", esStaff: true, rol: "operator" });
  filas.loans = [{ onchain_loan_id: 1, status: "repaid" }];
  const res = await GET(new Request("http://x/api/loans/status"));
  expect(res.status).toBe(200);
  expect(limites("loans")).toEqual([50]);
  expect(llamadas.some((l) => l.metodo === "or")).toBe(false);
});

it("la del cliente filtra por lo suyo, también con tope en las solicitudes que respalda", async () => {
  sesion.mockResolvedValue({ id: "ana", esStaff: false, wallet: "CANA" });
  filas.loan_applications = [{ id: "app1" }];
  filas.loans = [{ onchain_loan_id: 3, status: "active" }];
  const res = await GET(new Request("http://x/api/loans/status"));
  expect((await res.json()).prestamos).toHaveLength(1);
  expect(limites("loans")).toEqual([50]);
  expect(limites("loan_applications")).toEqual([50]);
  const or = llamadas.find((l) => l.metodo === "or")!.args[0] as string;
  expect(or).toBe("student_id.eq.ana,depositor_address.eq.CANA,application_id.in.(app1)");
  expect(cotizarPago).toHaveBeenCalledTimes(1);
});
