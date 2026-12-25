import { beforeEach, describe, expect, it, vi } from "vitest";

// Supabase de mentira: getClaims valida en local; getUser es la consulta de red.
const { auth, estado, consulta } = vi.hoisted(() => {
  const estado = { rol: "personal", autorizacion: null as string | null, congelada: null as string | null };
  const fila = (tabla: string) =>
    tabla === "profiles" ? { full_name: "Ana Rojas", handle: "ana", role: estado.rol, frozen_at: estado.congelada } : tabla === "wallets" ? { address: "GABC" } : null;
  return {
    estado,
    auth: { getClaims: vi.fn(), getUser: vi.fn() },
    consulta(tabla: string) {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order", "limit"]) q[m] = () => q;
      q.maybeSingle = async () => ({ data: fila(tabla), error: null });
      return q;
    },
  };
});
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ from: consulta }) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServidor: async () => ({ auth }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(estado.autorizacion ? { authorization: estado.autorizacion } : {}) }));

const { getSessionUser, pasoPendiente } = await import("@/lib/seguridad/auth");
import type { Usuario } from "@/lib/seguridad/auth";

const claims = { sub: "u1", email: "ana@x.co", aal: "aal1", amr: [{ method: "password", timestamp: 1 }] };

describe("getSessionUser", () => {
  beforeEach(() => {
    estado.rol = "personal";
    estado.autorizacion = null;
    estado.congelada = null;
    auth.getClaims.mockReset().mockResolvedValue({ data: { claims }, error: null });
    auth.getUser.mockReset().mockResolvedValue({ data: { user: { id: "u1", factors: [] } }, error: null });
  });

  it("a un cliente lo valida en local, sin la consulta de red a Supabase Auth", async () => {
    const u = await getSessionUser();
    expect(u).toMatchObject({ id: "u1", email: "ana@x.co", handle: "ana", wallet: "GABC", esStaff: false });
    expect(u?.sesion).toEqual({ aal: "aal1", metodos: claims.amr });
    expect(auth.getUser).not.toHaveBeenCalled();
  });

  it("marca la cuenta congelada por el equipo", async () => {
    expect((await getSessionUser())?.congelada).toBe(false);
    estado.congelada = "2026-12-01T00:00:00Z";
    expect((await getSessionUser())?.congelada).toBe(true);
  });

  it("la app móvil entra con su token Bearer", async () => {
    estado.autorizacion = "Bearer tok.de.app";
    expect(await getSessionUser()).toMatchObject({ id: "u1" });
    expect(auth.getClaims).toHaveBeenCalledWith("tok.de.app");
  });

  it("al equipo con token también lo confirma Supabase, con ese token", async () => {
    estado.rol = "admin";
    estado.autorizacion = "Bearer tok.del.admin";
    await getSessionUser();
    expect(auth.getUser).toHaveBeenCalledWith("tok.del.admin");
  });

  it("un token mal formado es lo mismo que no tener sesión", async () => {
    estado.autorizacion = "Bearer abc.def.ghi";
    auth.getClaims.mockRejectedValue(new Error("Invalid UTF-8 sequence"));
    expect(await getSessionUser()).toBeNull();
  });

  it("sin sesión válida devuelve null", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: new Error("jwt expired") });
    expect(await getSessionUser()).toBeNull();
  });

  it("al equipo lo confirma con Supabase en cada pedido", async () => {
    estado.rol = "operator";
    expect(await getSessionUser()).toMatchObject({ esStaff: true });
    expect(auth.getUser).toHaveBeenCalledOnce();
  });

  it("un operador desactivado pierde el acceso al instante, aunque su token siga vigente", async () => {
    estado.rol = "operator";
    const manana = new Date(Date.now() + 86_400_000).toISOString();
    auth.getUser.mockResolvedValue({ data: { user: { id: "u1", banned_until: manana, factors: [] } }, error: null });
    expect(await getSessionUser()).toBeNull();
  });

  it("si Supabase no confirma la sesión del equipo, no entra", async () => {
    estado.rol = "admin";
    auth.getUser.mockResolvedValue({ data: { user: null }, error: new Error("session not found") });
    expect(await getSessionUser()).toBeNull();
  });
});

const BASE: Usuario = {
  id: "u1",
  email: "a@b.co",
  fullName: "Ana",
  handle: null,
  role: "personal",
  esStaff: false,
  estudiante: null,
  kycStatus: null,
  kycMotivo: null,
  wallet: null,
  sesion: { aal: "aal1", metodos: [] },
  mfaConfigurado: false,
  congelada: false,
};

describe("pasoPendiente", () => {
  it("sin @usuario, el primer paso es 'usuario', tenga o no cuenta de dinero", () => {
    expect(pasoPendiente(BASE)).toBe("usuario");
    expect(pasoPendiente({ ...BASE, wallet: "GABC" })).toBe("usuario");
  });

  it("con @usuario pero sin cuenta de dinero, el paso es 'llave' (passkey)", () => {
    expect(pasoPendiente({ ...BASE, handle: "ana" })).toBe("llave");
  });

  it("una cuenta con passkey (C…) ya terminó el registro", () => {
    expect(pasoPendiente({ ...BASE, handle: "ana", wallet: "C" + "A".repeat(55) })).toBeNull();
  });

  it.each(["personal", "student", "guarantor"] as const)("una cuenta %s entra sin universidad ni identidad", (role) => {
    expect(pasoPendiente({ ...BASE, role, wallet: "GABC", handle: "ana" })).toBeNull();
  });

  it("el equipo nunca tiene paso pendiente, aunque le falte todo", () => {
    expect(pasoPendiente({ ...BASE, role: "operator", esStaff: true })).toBeNull();
  });
});
