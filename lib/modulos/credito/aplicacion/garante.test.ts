import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";

const m = {
  miembros: [] as { profile_id: string; status: string }[],
  identidad: new Map<string, string | null>(),
  invitacion: null as string | null,
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/comun/api", () => ({ ErrorApi: class extends Error {} }));
vi.mock("@/lib/modulos/credito/adaptadores/repositorio", () => ({
  identidadDe: async (id: string) => m.identidad.get(id) ?? null,
  garantePorInvitacion: async () => m.invitacion,
  identidades: async (ids: string[]) => new Map(ids.flatMap((id) => (m.identidad.get(id) ? [[id, m.identidad.get(id)!]] : []))),
}));
vi.mock("@/lib/modulos/familia/adaptadores/repositorio", () => ({
  familiaDe: async (id: string) => (m.miembros.some((x) => x.profile_id === id && x.status === "active") ? { id: "f1" } : null),
  miembrosDe: async () => m.miembros.map((x) => ({ ...x, role: "member", joined_at: null, created_at: "" })),
  perfiles: async (ids: string[]) => new Map(ids.map((id) => [id, { id, nombre: id.toUpperCase(), handle: id }])),
}));

const { elegirGarante, garanteDeFamilia, garantesPosibles } = await import("@/lib/modulos/credito/aplicacion/garante");
const ana = { id: "ana" } as Usuario;

beforeEach(() => {
  m.miembros = [
    { profile_id: "ana", status: "active" },
    { profile_id: "carlos", status: "active" },
    { profile_id: "luis", status: "invited" },
  ];
  m.identidad = new Map([["carlos", "approved"]]);
  m.invitacion = null;
});

describe("garante desde la familia", () => {
  it("un miembro activo con identidad enviada puede respaldar", async () => {
    expect(await garanteDeFamilia(ana, "carlos")).toBe("carlos");
    m.identidad.set("carlos", "pending");
    expect(await garanteDeFamilia(ana, "carlos")).toBe("carlos");
  });

  it("sin identidad, con borrador o rechazada, no", async () => {
    for (const estado of [null, "draft", "rejected"]) {
      m.identidad.set("carlos", estado);
      await expect(garanteDeFamilia(ana, "carlos")).rejects.toThrow(/verificar su identidad/);
    }
  });

  it("una invitación pendiente, alguien de fuera o uno mismo, no", async () => {
    await expect(garanteDeFamilia(ana, "luis")).rejects.toThrow(/todavía no aceptó/);
    await expect(garanteDeFamilia(ana, "eva")).rejects.toThrow("Esa persona no está en tu familia");
    await expect(garanteDeFamilia(ana, "ana")).rejects.toThrow("No puedes ser tu propio garante");
    m.miembros = [];
    await expect(garanteDeFamilia(ana, "carlos")).rejects.toThrow(/Únete a una familia/);
  });
});

describe("elegir el garante de una solicitud", () => {
  it("el de la familia gana a la invitación", async () => {
    m.invitacion = "rosa";
    expect(await elegirGarante(ana, "carlos")).toEqual({ id: "carlos", origen: "family" });
  });

  it("sin elegir, la última invitación aceptada; sin ella, ninguno", async () => {
    m.invitacion = "rosa";
    expect(await elegirGarante(ana)).toEqual({ id: "rosa", origen: "invitation" });
    m.invitacion = null;
    expect(await elegirGarante(ana)).toBeNull();
  });

  it("un familiar que no puede respaldar no cae a la invitación: se explica", async () => {
    m.invitacion = "rosa";
    await expect(elegirGarante(ana, "luis")).rejects.toThrow(/todavía no aceptó/);
  });
});

describe("garantes posibles", () => {
  it("los miembros activos, menos yo, con si pueden respaldar hoy", async () => {
    m.miembros.push({ profile_id: "sofia", status: "active" });
    m.identidad.set("sofia", "rejected");
    expect(await garantesPosibles(ana)).toEqual([
      { id: "carlos", nombre: "CARLOS", handle: "carlos", puede: true, motivo: null },
      { id: "sofia", nombre: "SOFIA", handle: "sofia", puede: false, motivo: "Primero tiene que verificar su identidad" },
    ]);
  });

  it("sin familia, ninguno", async () => {
    m.miembros = [];
    expect(await garantesPosibles(ana)).toEqual([]);
  });
});
