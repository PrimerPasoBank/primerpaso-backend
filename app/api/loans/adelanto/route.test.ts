import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const adelantoDe = vi.fn(async () => ({ capital: 1100, interes: 8, total: 1108, ahorro: 36.66 }));
vi.mock("@/lib/modulos/credito/aplicacion/adelanto", () => ({ adelantoDe }));

const { GET } = await import("@/app/api/loans/adelanto/route");

beforeEach(() => {
  sesion.mockResolvedValue({ id: "ana", esStaff: false, role: "personal", kycStatus: "approved", wallet: "CANA", congelada: false });
  adelantoDe.mockClear();
});

it("cotiza saldar el crédito hoy, sin guardarlo en caché", async () => {
  const res = await GET(new Request("http://x/api/loans/adelanto?loanId=7"));
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(await res.json()).toEqual({ adelanto: { capital: 1100, interes: 8, total: 1108, ahorro: 36.66 } });
  expect(adelantoDe).toHaveBeenCalledWith(expect.objectContaining({ id: "ana" }), 7);
});

it("un número de crédito que no es válido se rechaza sin ir a la red", async () => {
  for (const malo of ["", "abc", "-1", "1.5"]) {
    const res = await GET(new Request(`http://x/api/loans/adelanto?loanId=${malo}`));
    expect(res.status).toBe(400);
  }
  expect(adelantoDe).not.toHaveBeenCalled();
});

it("sin sesión no cotiza", async () => {
  sesion.mockResolvedValue(null);
  const res = await GET(new Request("http://x/api/loans/adelanto?loanId=7"));
  expect(res.status).toBe(401);
});
