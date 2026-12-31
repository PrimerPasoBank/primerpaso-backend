import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));

// Base simulada: guarda cada fila insertada por tabla.
const filas: { tabla: string; fila: Record<string, unknown> }[] = [];
const AJUSTES = { min_amount_usd: 50, max_amount_usd: 5000, max_installments: 12, max_ltv_bps: 9000, rate_bps: 1200 };
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from: (tabla: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "not", "order", "limit"]) q[m] = () => q;
      q.insert = (fila: Record<string, unknown>) => {
        filas.push({ tabla, fila });
        return q;
      };
      q.single = async () => (tabla === "platform_settings" ? { data: AJUSTES } : { data: { id: "s1" }, error: null });
      // Consultas que se esperan directo (el conteo de solicitudes en curso, los avisos).
      q.then = (ok: (r: unknown) => unknown) => ok({ count: 0, error: null });
      return q;
    },
  }),
}));
const elegirGarante = vi.fn();
vi.mock("@/lib/modulos/credito/aplicacion/garante", () => ({ elegirGarante }));

const { POST } = await import("@/app/api/applications/route");
const ana = {
  id: "ana",
  fullName: "Ana Rojas",
  email: "ana@example.test",
  handle: "ana",
  esStaff: false,
  wallet: "CANA",
  kycStatus: "approved",
  estudiante: { university: "UMSA" },
};
const ID = "8f9a2c34-1b6d-4e2a-9c3f-0a1b2c3d4e5f";
const pedir = (extra = {}) =>
  POST(new Request("http://x", { method: "POST", body: JSON.stringify({ amountUsd: "900", installments: "6", purpose: "tuition", ...extra }) }));
const solicitud = () => filas.find((f) => f.tabla === "loan_applications")?.fila;
const avisos = () => filas.filter((f) => f.tabla === "notifications").map((f) => f.fila);

beforeEach(() => {
  vi.clearAllMocks();
  filas.length = 0;
  sesion.mockResolvedValue(ana);
});

describe("POST /api/applications", () => {
  it("con un familiar como garante: queda registrado y se le avisa", async () => {
    elegirGarante.mockResolvedValue({ id: ID, origen: "family" });
    expect((await pedir({ garanteId: ID })).status).toBe(200);
    expect(elegirGarante).toHaveBeenCalledWith(ana, ID);
    expect(solicitud()).toMatchObject({ guarantor_id: ID, guarantor_source: "family", amount_usd: 900, collateral_amount: 1000 });
    expect(avisos()).toEqual([expect.objectContaining({ profile_id: ID, type: "guarantor_chosen", payload: { por: "ana", nombre: "Ana Rojas", monto: 900 } })]);
  });

  it("con la invitación aceptada: queda como invitación y no se avisa de nuevo", async () => {
    elegirGarante.mockResolvedValue({ id: "rosa", origen: "invitation" });
    expect((await pedir()).status).toBe(200);
    expect(solicitud()).toMatchObject({ guarantor_id: "rosa", guarantor_source: "invitation" });
    expect(avisos()).toEqual([]);
  });

  it("sin garante: sin origen", async () => {
    elegirGarante.mockResolvedValue(null);
    await pedir();
    expect(solicitud()).toMatchObject({ guarantor_id: null, guarantor_source: null });
  });

  it("un garante inválido de la familia no crea la solicitud", async () => {
    const { ErrorApi } = await import("@/lib/comun/api");
    elegirGarante.mockRejectedValue(new ErrorApi("Esa persona todavía no aceptó tu invitación a la familia", 409));
    const res = await pedir({ garanteId: ID });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/todavía no aceptó/);
    expect(solicitud()).toBeUndefined();
  });

  it("una cuenta congelada no pide crédito", async () => {
    sesion.mockResolvedValue({ ...ana, congelada: true });
    expect((await pedir()).status).toBe(423);
    expect(elegirGarante).not.toHaveBeenCalled();
  });
});
