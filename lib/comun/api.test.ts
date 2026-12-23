import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServidor: async () => ({}) }));

const { ErrorApi, manejar } = await import("@/lib/comun/api");

const responder = (e: unknown) => manejar(async () => { throw e; })();

describe("manejar", () => {
  it("un error interno (500) no le muestra al usuario el texto de la base", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await responder(new ErrorApi('relation "transfers" column "unsigned_xdr" does not exist', 500));
    expect(r.status).toBe(500);
    const { error } = await r.json();
    expect(error).not.toMatch(/transfers|column|relation/);
    expect(console.error).toHaveBeenCalled();
  });

  it("los mensajes pensados para el usuario se mantienen", async () => {
    const r = await responder(new ErrorApi("No tienes saldo suficiente para este envío", 400));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "No tienes saldo suficiente para este envío" });
  });

  it("cualquier error que no sea ErrorApi es interno: no se muestra su texto", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await responder(new Error('duplicate key value violates unique constraint "profiles_pkey"'));
    expect(r.status).toBe(500);
    expect((await r.json()).error).not.toMatch(/profiles|constraint/);
  });

  it("los errores de contrato llegan traducidos y como error del pedido", async () => {
    vi.doMock("@/lib/cadena/stellar", () => ({}));
    const { ErrorContrato } = await import("@/lib/cadena/soroban");
    const r = await responder(new ErrorContrato("HostError: Error(Contract, #8)"));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "El monto supera el 80% de la garantía." });
  });

  it("conserva el código para que el cliente reaccione", async () => {
    const r = await responder(new ErrorApi("Verifica tu código", 403, "MFA_REQUERIDO"));
    expect(await r.json()).toEqual({ error: "Verifica tu código", codigo: "MFA_REQUERIDO" });
  });
});
