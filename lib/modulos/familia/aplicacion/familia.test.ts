import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";
import type { Miembro } from "@/lib/modulos/familia/dominio/familia";

type Fila = Miembro & { family_id: string; invited_by: string | null };
const inicial = () => ({
  familias: [] as { id: string; nombre: string; creada: string }[],
  filas: [] as Fila[],
  avisos: [] as [string, string, unknown][],
});
const m = inicial();
const AHORA = "2026-12-01T12:00:00Z";
const activa = (id: string) => m.filas.find((f) => f.profile_id === id && f.status === "active");

vi.mock("server-only", () => ({}));
vi.mock("@/lib/comun/api", () => ({
  ErrorApi: class extends Error {
    constructor(msg: string, public status = 400) {
      super(msg);
    }
  },
  auditar: async () => {},
  notificar: async (id: string, tipo: string, datos: unknown) => {
    m.avisos.push([id, tipo, datos]);
  },
}));
vi.mock("@/lib/pagos/repositorio", () => ({
  buscarPorHandle: async (h: string) => (h === "nadie" ? null : { id: h, handle: h, nombre: h, wallet: `C${h}` }),
}));
vi.mock("@/lib/modulos/familia/adaptadores/repositorio", () => ({
  familiaDe: async (id: string) => m.familias.find((f) => f.id === activa(id)?.family_id) ?? null,
  miembrosDe: async (fid: string) => m.filas.filter((f) => f.family_id === fid),
  invitacionesDe: async (id: string) =>
    m.filas
      .filter((f) => f.profile_id === id && f.status === "invited")
      .map((f) => ({ familia: m.familias.find((x) => x.id === f.family_id)!, invitadoPor: f.invited_by, creada: f.created_at })),
  perfiles: async (ids: string[]) => new Map(ids.map((id) => [id, { id, nombre: id.toUpperCase(), handle: id }])),
  crear: async (id: string, nombre: string) => {
    if (activa(id)) return null;
    const fid = `f${m.familias.length + 1}`;
    m.familias.push({ id: fid, nombre, creada: AHORA });
    m.filas.push({ family_id: fid, profile_id: id, role: "owner", status: "active", joined_at: AHORA, created_at: AHORA, invited_by: null });
    return fid;
  },
  invitar: async (fid: string, id: string, por: string) => {
    m.filas.push({ family_id: fid, profile_id: id, role: "member", status: "invited", joined_at: null, created_at: AHORA, invited_by: por });
    return true;
  },
  aceptar: async (fid: string, id: string) => {
    const f = m.filas.find((x) => x.family_id === fid && x.profile_id === id && x.status === "invited");
    if (!f) return "sin_invitacion";
    if (activa(id)) return "ya_en_otra";
    Object.assign(f, { status: "active", joined_at: AHORA });
    return "ok";
  },
  borrarInvitacion: async (fid: string, id: string) => {
    const i = m.filas.findIndex((x) => x.family_id === fid && x.profile_id === id && x.status === "invited");
    if (i >= 0) m.filas.splice(i, 1);
    return i >= 0;
  },
  quitarMiembro: async (fid: string, id: string) => {
    const i = m.filas.findIndex((x) => x.family_id === fid && x.profile_id === id && x.role === "member");
    if (i >= 0) m.filas.splice(i, 1);
    return i >= 0;
  },
  salir: async (fid: string, id: string) => {
    const i = m.filas.findIndex((x) => x.family_id === fid && x.profile_id === id && x.status === "active");
    if (i < 0) return "no_es_miembro";
    const otros = m.filas.some((x) => x.family_id === fid && x.status === "active" && x.profile_id !== id);
    if (m.filas[i].role === "owner" && otros) return "debe_pasar";
    m.filas.splice(i, 1);
    return "ok";
  },
  pedidoDelMes: async (id: string) => (id === "carlos" ? 120_000_000 : 0),
  ponerLimite: async (fid: string, id: string, stroops: number | null) => {
    const f = m.filas.find((x) => x.family_id === fid && x.profile_id === id && x.status === "active" && x.role === "member");
    if (f) f.monthly_limit_stroops = stroops;
    return Boolean(f);
  },
  pasar: async (fid: string, dueno: string, nuevo: string) => {
    const d = m.filas.find((x) => x.family_id === fid && x.profile_id === dueno && x.role === "owner");
    const n = m.filas.find((x) => x.family_id === fid && x.profile_id === nuevo && x.status === "active");
    if (!d) return "no_es_dueno";
    if (!n || n === d) return "no_es_miembro";
    d.role = "member";
    n.role = "owner";
    return "ok";
  },
}));

const app = await import("@/lib/modulos/familia/aplicacion/familia");
const u = (id: string) => ({ id, handle: id, fullName: id, wallet: `C${id}` }) as Usuario;
const [ana, carlos, luis] = ["ana", "carlos", "luis"].map(u);
beforeEach(() => {
  Object.assign(m, inicial());
});

describe("crear e invitar", () => {
  it("crea la familia con un nombre limpio y quien la crea es el dueño", async () => {
    const r = await app.crearFamilia(ana, "  Los   Rojas ");
    expect(r.familia).toMatchObject({ nombre: "Los Rojas", soyDueno: true, maximo: 5 });
    expect(r.familia?.miembros).toEqual([expect.objectContaining({ id: "ana", rol: "dueno", estado: "activo", yo: true })]);
    await expect(app.crearFamilia(ana, "Otra")).rejects.toThrow(/Ya estás en una familia/);
    await expect(app.crearFamilia(carlos, "  ")).rejects.toThrow(/nombre/);
  });

  it("sin familia sugiere un nombre con su apellido; con familia dice su plan, gratis en el piloto", async () => {
    const rojas = { ...ana, fullName: "Ana María Rojas Quispe" } as Usuario;
    expect((await app.verFamilia(rojas)).sugerido).toBe("Familia Rojas");
    expect((await app.verFamilia(ana)).sugerido).toBeNull();
    const r = await app.crearFamilia(rojas, "Familia Rojas");
    expect(r.familia?.plan).toEqual({ nombre: "Familia", precioCentavos: 299, enPiloto: true, cobroMensual: 0 });
    expect(r.sugerido).toBeNull();
  });

  it("invita por @usuario y le avisa; un usuario que no existe se explica", async () => {
    await app.crearFamilia(ana, "Rojas");
    const r = await app.invitarAFamilia(ana, "carlos");
    expect(r.familia?.miembros.map((x) => [x.id, x.estado])).toEqual([["ana", "activo"], ["carlos", "invitado"]]);
    expect(m.avisos).toContainEqual(["carlos", "family_invited", { familia: "Rojas", por: "ana", nombre: "ana" }]);
    await expect(app.invitarAFamilia(ana, "nadie")).rejects.toThrow("No encontramos ese usuario");
    await expect(app.invitarAFamilia(ana, "carlos")).rejects.toThrow("Ya invitaste a esa persona");
    await expect(app.invitarAFamilia(luis, "carlos")).rejects.toThrow("Todavía no estás en una familia");
  });
});

describe("aceptar, rechazar, salir y quitar", () => {
  beforeEach(async () => {
    await app.crearFamilia(ana, "Rojas");
    await app.invitarAFamilia(ana, "carlos");
    await app.invitarAFamilia(ana, "luis");
    m.avisos = [];
  });

  it("quien acepta ve la familia y los demás reciben un aviso", async () => {
    const antes = await app.verFamilia(carlos);
    expect(antes.familia).toBeNull();
    expect(antes.invitaciones).toEqual([expect.objectContaining({ familiaId: "f1", nombre: "Rojas", invitadoPor: { nombre: "ANA", handle: "ana" } })]);
    const r = await app.aceptarInvitacion(carlos, "f1");
    expect(r.familia?.soyDueno).toBe(false);
    expect(m.avisos).toEqual([["ana", "family_joined", { quien: "carlos", nombre: "carlos" }]]);
    await expect(app.aceptarInvitacion(carlos, "f1")).rejects.toThrow(/Ya estás en una familia|ya no existe/);
  });

  it("rechazar borra la invitación", async () => {
    expect((await app.rechazarInvitacion(luis, "f1")).invitaciones).toEqual([]);
    await expect(app.rechazarInvitacion(luis, "f1")).rejects.toThrow("Esta invitación ya no existe");
  });

  it("el dueño quita a un miembro (con aviso) o cancela una invitación (sin aviso)", async () => {
    await app.aceptarInvitacion(carlos, "f1");
    m.avisos = [];
    await expect(app.quitarDeFamilia(carlos, "ana")).rejects.toThrow(/Solo quien creó la familia/);
    await app.quitarDeFamilia(ana, "carlos");
    await app.quitarDeFamilia(ana, "luis");
    expect((await app.verFamilia(ana)).familia?.miembros.map((x) => x.id)).toEqual(["ana"]);
    expect(m.avisos).toEqual([["carlos", "family_removed", { familia: "Rojas" }]]);
  });

  it("el dueño no sale sin pasar la administración; al pasarla, el nuevo dueño recibe un aviso", async () => {
    await app.aceptarInvitacion(carlos, "f1");
    m.avisos = [];
    await expect(app.salirDeFamilia(ana)).rejects.toThrow("Antes de salir, elige quién va a administrar la familia");
    await expect(app.pasarAdministracion(carlos, "ana")).rejects.toThrow(/Solo quien administra/);
    await expect(app.pasarAdministracion(ana, "luis")).rejects.toThrow(/todavía no aceptó/);
    const r = await app.pasarAdministracion(ana, "carlos");
    expect(r.familia?.soyDueno).toBe(false);
    expect(m.avisos).toEqual([["carlos", "family_owner_changed", { familia: "Rojas", por: "ana", nombre: "ana" }]]);
    expect((await app.salirDeFamilia(ana)).familia).toBeNull();
  });

  it("el dueño pone un límite mensual; el miembro ve el suyo, los demás no lo ven", async () => {
    await app.aceptarInvitacion(carlos, "f1");
    await app.aceptarInvitacion(luis, "f1");
    m.avisos = [];
    await expect(app.ponerLimite(carlos, "luis", 100_000_000n)).rejects.toThrow(/Solo quien administra/);
    const r = await app.ponerLimite(ana, "carlos", 500_000_000n);
    expect(r.familia?.miembros.find((x) => x.id === "carlos")).toMatchObject({ limite: "500000000", usado: "120000000" });
    // Sin límite no se calcula lo usado.
    expect(r.familia?.miembros.find((x) => x.id === "luis")).toMatchObject({ limite: null, usado: null });
    expect(m.avisos).toEqual([["carlos", "family_limit_changed", { limite: "500000000", por: "ana", nombre: "ana" }]]);
    const deCarlos = (await app.verFamilia(carlos)).familia!.miembros;
    expect(deCarlos.find((x) => x.id === "carlos")?.limite).toBe("500000000");
    const deLuis = (await app.verFamilia(luis)).familia!.miembros;
    expect(deLuis.find((x) => x.id === "carlos")).toMatchObject({ limite: null, usado: null });
    await app.ponerLimite(ana, "carlos", null);
    expect((await app.verFamilia(carlos)).familia!.miembros.find((x) => x.id === "carlos")?.limite).toBeNull();
    expect(m.avisos.at(-1)).toEqual(["carlos", "family_limit_changed", { limite: null, por: "ana", nombre: "ana" }]);
  });

  it("lo que ve un miembro de los demás no trae su cuenta, su correo ni su saldo", async () => {
    await app.aceptarInvitacion(carlos, "f1");
    const vista = await app.verFamilia(carlos);
    const claves = new Set(vista.familia!.miembros.flatMap((x) => Object.keys(x)));
    expect([...claves].sort()).toEqual(["desde", "estado", "handle", "id", "limite", "nombre", "rol", "usado", "yo"]);
    expect(JSON.stringify(vista)).not.toMatch(/wallet|saldo|balance|email|@example|Cana|Ccarlos/i);
  });

  it("al salir, los que quedan reciben un aviso", async () => {
    await app.aceptarInvitacion(carlos, "f1");
    m.avisos = [];
    expect((await app.salirDeFamilia(carlos)).familia).toBeNull();
    expect(m.avisos).toEqual([["ana", "family_left", { quien: "carlos", nombre: "carlos" }]]);
  });
});
