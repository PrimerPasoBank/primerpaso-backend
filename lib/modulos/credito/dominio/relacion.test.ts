import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";

// Solicitudes de la base simulada, por id.
const solicitudes: Record<string, { guarantor_id: string | null }> = {};
vi.mock("@/lib/supabase/server", () => ({ supabaseServidor: async () => ({}) }));
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from: () => ({ select: () => ({ eq: (_: string, id: string) => ({ maybeSingle: async () => ({ data: solicitudes[id] ?? null }) }) }) }),
  }),
}));

const { exigirIdentidad, puedeVerPrestamo } = await import("@/lib/modulos/credito/aplicacion/prestamos");
const { relacionSolicitud } = await import("@/lib/modulos/credito/dominio/relacion");

const ana = {
  id: "ana", handle: "ana", role: "personal", esStaff: false, wallet: "GANA", kycStatus: "approved",
} as Usuario;
const prestamo = (student_id: string, application_id: string) => ({
  student_id, application_id, borrower_address: `G${student_id}`, depositor_address: "GTERCERO",
});

beforeEach(() => {
  solicitudes.propia = { guarantor_id: "rosa" };
  solicitudes.respaldada = { guarantor_id: "ana" };
  solicitudes.ajena = { guarantor_id: "rosa" };
});

describe("permisos según la relación con el préstamo", () => {
  it("la misma persona pide uno y respalda otro", async () => {
    expect(await puedeVerPrestamo(prestamo("ana", "propia"), ana)).toBe(true);
    expect(await puedeVerPrestamo(prestamo("carlos", "respaldada"), ana)).toBe(true);
  });

  it("las cuentas anteriores conservan su acceso sin importar el rol", async () => {
    for (const role of ["student", "guarantor"] as const) {
      expect(await puedeVerPrestamo(prestamo("ana", "propia"), { ...ana, role })).toBe(true);
      expect(await puedeVerPrestamo(prestamo("carlos", "respaldada"), { ...ana, role })).toBe(true);
    }
  });

  it("nadie ve un préstamo ajeno", async () => {
    expect(await puedeVerPrestamo(prestamo("carlos", "ajena"), ana)).toBe(false);
  });

  it("separa las solicitudes propias de las que respalda", () => {
    expect(relacionSolicitud({ student_id: "ana", guarantor_id: "rosa" }, "ana")).toBe("propia");
    expect(relacionSolicitud({ student_id: "carlos", guarantor_id: "ana" }, "ana")).toBe("respaldo");
    expect(relacionSolicitud({ student_id: "carlos", guarantor_id: "rosa" }, "ana")).toBeNull();
  });
});

describe("identidad para usar crédito", () => {
  it("la acepta enviada o aprobada", () => {
    expect(() => exigirIdentidad({ ...ana, kycStatus: "pending" })).not.toThrow();
    expect(() => exigirIdentidad(ana)).not.toThrow();
  });
  it("la exige si falta o fue rechazada", () => {
    expect(() => exigirIdentidad({ ...ana, kycStatus: null })).toThrow("Verifica tu identidad");
    expect(() => exigirIdentidad({ ...ana, kycStatus: "rejected" })).toThrow("rechazada");
  });
});
