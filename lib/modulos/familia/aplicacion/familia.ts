// Familia: crear el grupo, invitar por @usuario, aceptar o rechazar, salir y
// quitar. Cada cambio avisa a quien le toca.
import "server-only";
import { auditar, ErrorApi, notificar } from "@/lib/comun/api";
import { buscarPorHandle } from "@/lib/pagos/repositorio";
import type { Usuario } from "@/lib/seguridad/auth";
import {
  aceptar,
  borrarInvitacion,
  crear,
  familiaDe,
  invitacionesDe,
  invitar,
  miembrosDe,
  pasar,
  pedidoDelMes,
  ponerLimite as guardarLimite,
  perfiles,
  quitarMiembro,
  salir,
  type Familia,
} from "@/lib/modulos/familia/adaptadores/repositorio";
import {
  activos,
  MAXIMO_MIEMBROS,
  motivoAlAceptar,
  motivoAlSalir,
  motivoParaNoPasar,
  motivoParaNoLimitar,
  motivoParaNoInvitar,
  motivoParaNoQuitar,
  nombreDeFamilia,
  nombreSugerido,
  type Miembro,
} from "@/lib/modulos/familia/dominio/familia";
import { cobroMensual, EN_PILOTO, PLAN_FAMILIA } from "@/lib/negocio/planes";
import { firma, quien as quienEs } from "@/lib/modulos/familia/aplicacion/firma";
import { mesDe, rangoDelMes } from "@/lib/pagos/filtros-movimientos";

export type MiembroVisible = {
  id: string;
  nombre: string;
  handle: string | null;
  rol: "dueno" | "miembro";
  estado: "activo" | "invitado";
  desde: string;
  /** Es la persona que pregunta. */
  yo: boolean;
  /** Límite mensual para pedir, en stroops. Solo lo ven el dueño y el propio miembro. */
  limite: string | null;
  /** Lo que ya pidió este mes, si tiene límite visible. */
  usado: string | null;
};
/** El plan de quien está en una familia (docs/negocio-precios.md). */
export type PlanVisible = { nombre: "Familia"; precioCentavos: number; enPiloto: boolean; cobroMensual: number };
export type MiFamilia = {
  familia: (Familia & { miembros: MiembroVisible[]; soyDueno: boolean; maximo: number; plan: PlanVisible }) | null;
  /** Sin familia: un nombre para empezar, con su apellido ("Familia Rojas"). */
  sugerido: string | null;
  invitaciones: { familiaId: string; nombre: string; invitadoPor: { nombre: string; handle: string | null } | null; creada: string }[];
};

const PLAN: PlanVisible = {
  nombre: "Familia",
  precioCentavos: PLAN_FAMILIA.centavos,
  enPiloto: EN_PILOTO,
  cobroMensual: cobroMensual("familia", { piloto: EN_PILOTO }),
};

async function visibles(miembros: Miembro[], yo: string, ahora = new Date()): Promise<MiembroVisible[]> {
  const soyDueno = miembros.some((m) => m.profile_id === yo && m.role === "owner");
  const veLimite = (m: Miembro) => (soyDueno || m.profile_id === yo) && !!m.monthly_limit_stroops;
  // Lo usado solo se consulta para quien tiene un límite que se puede ver.
  const desde = rangoDelMes(mesDe(ahora)).desde;
  const conLimite = miembros.filter(veLimite);
  const [quien, usados] = await Promise.all([
    perfiles(miembros.map((m) => m.profile_id)),
    Promise.all(conLimite.map(async (m) => [m.profile_id, await pedidoDelMes(m.profile_id, desde)] as const)),
  ]);
  const usado = new Map(usados);
  return miembros.map((m) => {
    const p = quien.get(m.profile_id);
    return {
      id: m.profile_id,
      nombre: p?.nombre ?? "Alguien",
      handle: p?.handle ?? null,
      rol: m.role === "owner" ? "dueno" : "miembro",
      estado: m.status === "active" ? "activo" : "invitado",
      desde: m.joined_at ?? m.created_at,
      yo: m.profile_id === yo,
      limite: veLimite(m) ? String(m.monthly_limit_stroops) : null,
      usado: usado.has(m.profile_id) ? String(usado.get(m.profile_id)) : null,
    };
  });
}

/** Invitaciones a una familia que la persona todavía no respondió, con quién la invitó. */
export async function invitacionesParaMi(user: Pick<Usuario, "id">): Promise<MiFamilia["invitaciones"]> {
  const recibidas = await invitacionesDe(user.id);
  if (!recibidas.length) return [];
  const quien = await perfiles(recibidas.flatMap((i) => (i.invitadoPor ? [i.invitadoPor] : [])));
  return recibidas.map((i) => {
    const p = i.invitadoPor ? quien.get(i.invitadoPor) : undefined;
    return { familiaId: i.familia.id, nombre: i.familia.nombre, invitadoPor: p ? { nombre: p.nombre, handle: p.handle } : null, creada: i.creada };
  });
}

export async function verFamilia(user: Usuario): Promise<MiFamilia> {
  const [familia, invitaciones] = await Promise.all([familiaDe(user.id), invitacionesParaMi(user)]);
  if (!familia) return { familia: null, invitaciones, sugerido: nombreSugerido(user.fullName) };
  const miembros = await miembrosDe(familia.id);
  return {
    familia: {
      ...familia,
      miembros: await visibles(miembros, user.id),
      soyDueno: miembros.some((m) => m.profile_id === user.id && m.role === "owner"),
      maximo: MAXIMO_MIEMBROS,
      plan: PLAN,
    },
    invitaciones,
    sugerido: null,
  };
}

/** La familia de la persona con sus miembros, o un error si no tiene. */
async function laMia(user: Usuario): Promise<{ familia: Familia; miembros: Miembro[] }> {
  const familia = await familiaDe(user.id);
  if (!familia) throw new ErrorApi("Todavía no estás en una familia", 404);
  return { familia, miembros: await miembrosDe(familia.id) };
}

export async function crearFamilia(user: Usuario, nombre: string): Promise<MiFamilia> {
  const limpio = nombreDeFamilia(nombre);
  if (!limpio) throw new ErrorApi("Ponle un nombre de hasta 40 caracteres a tu familia");
  if (!user.handle) throw new ErrorApi("Elige tu usuario para crear una familia", 409);
  const id = await crear(user.id, limpio);
  if (!id) throw new ErrorApi("Ya estás en una familia. Sal de ella para crear otra", 409);
  await auditar(user.id, "family_created", "family", id);
  return verFamilia(user);
}

export async function invitarAFamilia(user: Usuario, handle: string): Promise<MiFamilia> {
  const { familia, miembros } = await laMia(user);
  const invitado = await buscarPorHandle(handle);
  if (!invitado) throw new ErrorApi("No encontramos ese usuario. Revisa que esté bien escrito", 404);
  const motivo = motivoParaNoInvitar(miembros, user.id, invitado.id);
  if (motivo) throw new ErrorApi(motivo, 409);
  if (!(await invitar(familia.id, invitado.id, user.id))) throw new ErrorApi("Ya invitaste a esa persona", 409);
  await notificar(invitado.id, "family_invited", { familia: familia.nombre, ...firma(user) });
  return verFamilia(user);
}

export async function aceptarInvitacion(user: Usuario, familiaId: string): Promise<MiFamilia> {
  const motivo = motivoAlAceptar(await aceptar(familiaId, user.id, MAXIMO_MIEMBROS));
  if (motivo) throw new ErrorApi(motivo, 409);
  const otros = activos(await miembrosDe(familiaId)).filter((m) => m.profile_id !== user.id);
  await Promise.all(otros.map((m) => notificar(m.profile_id, "family_joined", quienEs(user))));
  return verFamilia(user);
}

export async function rechazarInvitacion(user: Usuario, familiaId: string): Promise<MiFamilia> {
  if (!(await borrarInvitacion(familiaId, user.id))) throw new ErrorApi("Esta invitación ya no existe", 404);
  return verFamilia(user);
}

export async function salirDeFamilia(user: Usuario): Promise<MiFamilia> {
  const { familia, miembros } = await laMia(user);
  const motivo = motivoAlSalir(await salir(familia.id, user.id));
  if (motivo) throw new ErrorApi(motivo, 409);
  const quedan = activos(miembros).filter((m) => m.profile_id !== user.id);
  await Promise.all(quedan.map((m) => notificar(m.profile_id, "family_left", quienEs(user))));
  return verFamilia(user);
}

/** El dueño le deja la administración a otro miembro activo y queda como miembro. */
export async function pasarAdministracion(user: Usuario, perfilId: string): Promise<MiFamilia> {
  const { familia, miembros } = await laMia(user);
  const motivo = motivoParaNoPasar(miembros, user.id, perfilId);
  if (motivo) throw new ErrorApi(motivo, 409);
  // La base vuelve a revisar con la familia bloqueada: otro pedido pudo cambiarla.
  const r = await pasar(familia.id, user.id, perfilId);
  if (r !== "ok") throw new ErrorApi(r === "no_es_dueno" ? "Ya no administras esta familia" : "Esa persona ya no está en tu familia", 409);
  await auditar(user.id, "family_owner_changed", "family", familia.id, { nuevo: perfilId });
  await notificar(perfilId, "family_owner_changed", { familia: familia.nombre, ...firma(user) });
  return verFamilia(user);
}

/** El dueño pone (o quita, con null) cuánto puede pedir un miembro al mes. */
export async function ponerLimite(user: Usuario, perfilId: string, stroops: bigint | null): Promise<MiFamilia> {
  const { familia, miembros } = await laMia(user);
  const motivo = motivoParaNoLimitar(miembros, user.id, perfilId);
  if (motivo) throw new ErrorApi(motivo, 409);
  if (!(await guardarLimite(familia.id, perfilId, stroops === null ? null : Number(stroops)))) {
    throw new ErrorApi("Esa persona ya no está en tu familia", 409);
  }
  const limite = stroops === null ? null : String(stroops);
  await auditar(user.id, "family_limit_changed", "family", familia.id, { miembro: perfilId, limite });
  await notificar(perfilId, "family_limit_changed", { limite, ...firma(user) });
  return verFamilia(user);
}

/** Quita a un miembro o cancela una invitación. Solo el dueño. */
export async function quitarDeFamilia(user: Usuario, perfilId: string): Promise<MiFamilia> {
  const { familia, miembros } = await laMia(user);
  const motivo = motivoParaNoQuitar(miembros, user.id, perfilId);
  if (motivo) throw new ErrorApi(motivo, 409);
  const era = miembros.find((m) => m.profile_id === perfilId);
  if (era?.status === "invited") {
    await borrarInvitacion(familia.id, perfilId);
  } else if (await quitarMiembro(familia.id, perfilId)) {
    await notificar(perfilId, "family_removed", { familia: familia.nombre });
  }
  return verFamilia(user);
}
