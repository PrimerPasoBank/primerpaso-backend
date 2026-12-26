import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServidor: async () => ({}) }));
vi.mock("@/lib/cadena/stellar", () => ({}));

const { ErrorApi, manejar } = await import("@/lib/comun/api");
// Se carga aquí y no dentro de la prueba: el SDK de Stellar tarda en importarse
// en frío y haría pasar la prueba del límite de 5 segundos.
const { ErrorContrato } = await import("@/lib/cadena/soroban");

const responder = (e: unknown) => manejar(async () => { throw e; })();

describe("manejar", () => {
  it("agrega los tiempos por fase en Server-Timing, también en los errores", async () => {
    const { medir } = await import("@/lib/comun/tiempos");
    const ok = await manejar(async () => {
      await medir("db", async () => {});
      return Response.json({ ok: true });
    })();
    expect(ok.headers.get("Server-Timing")).toMatch(/^db;dur=[\d.]+, total;dur=[\d.]+$/);
    const malo = await responder(new ErrorApi("No encontramos ese usuario", 404));
    expect(malo.headers.get("Server-Timing")).toMatch(/^total;dur=/);
  });

  it("una respuesta con cabeceras inmutables se devuelve igual, con sus datos", async () => {
    const original = Response.redirect("http://x/otra", 302);
    const r = await manejar(async () => original)();
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe("http://x/otra");
    expect(r.headers.get("Server-Timing")).toMatch(/total;dur=/);
  });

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
    const r = await responder(new ErrorContrato("HostError: Error(Contract, #8)"));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "El monto supera el 80% de la garantía." });
  });

  it("un error de contrato sin traducción ni los de la red muestran su número o su jerga", async () => {
    for (const crudo of ["HostError: Error(Contract, #99)", "trustline entry is missing", "Account not found", "algo raro"]) {
      const { error } = await (await responder(new ErrorContrato(crudo))).json();
      expect(error).not.toMatch(/#\d|contrato|trustline|USDC|simular|red/i);
    }
  });

  it("conserva el código para que el cliente reaccione", async () => {
    const r = await responder(new ErrorApi("Verifica tu código", 403, "MFA_REQUERIDO"));
    expect(await r.json()).toEqual({ error: "Verifica tu código", codigo: "MFA_REQUERIDO" });
  });
});
