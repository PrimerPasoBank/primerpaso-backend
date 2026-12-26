// Elegir garante desde la familia: sin código, porque la familia ya se
// aceptó entre las dos personas. El código sigue para quien no tiene cuenta.
import "server-only";
import { ErrorApi } from "@/lib/comun/api";
import type { Usuario } from "@/lib/seguridad/auth";
import { garantePorInvitacion, identidadDe, identidades } from "@/lib/modulos/credito/adaptadores/repositorio";
import { familiaDe, miembrosDe, perfiles } from "@/lib/modulos/familia/adaptadores/repositorio";
import { motivoParaNoRespaldar } from "@/lib/modulos/familia/dominio/familia";

/**
 * Comprueba que `garanteId` puede respaldar a la persona desde su familia y
 * devuelve su id. Como con una invitación, quien respalda necesita haber
 * enviado su identidad (y que no esté rechazada).
 */
const identidadSirve = (estado: string | null | undefined) => Boolean(estado) && estado !== "draft" && estado !== "rejected";

export type GarantePosible = { id: string; nombre: string; handle: string | null; puede: boolean; motivo: string | null };

/**
 * Los miembros activos de la familia (menos uno mismo) y si pueden respaldar
 * hoy, para que la web no ofrezca a alguien que luego sería rechazado.
 */
export async function garantesPosibles(user: Usuario): Promise<GarantePosible[]> {
  const familia = await familiaDe(user.id);
  if (!familia) return [];
  const otros = (await miembrosDe(familia.id)).filter((m) => m.status === "active" && m.profile_id !== user.id);
  const ids = otros.map((m) => m.profile_id);
  const [quien, estados] = await Promise.all([perfiles(ids), identidades(ids)]);
  return ids.map((id) => {
    const puede = identidadSirve(estados.get(id));
    const p = quien.get(id);
    return { id, nombre: p?.nombre ?? "Alguien", handle: p?.handle ?? null, puede, motivo: puede ? null : "Primero tiene que verificar su identidad" };
  });
}

export async function garanteDeFamilia(user: Usuario, garanteId: string): Promise<string> {
  const familia = await familiaDe(user.id);
  const motivo = motivoParaNoRespaldar(familia ? await miembrosDe(familia.id) : [], user.id, garanteId);
  if (motivo) throw new ErrorApi(motivo, 409);
  if (!identidadSirve(await identidadDe(garanteId))) {
    throw new ErrorApi("Tu garante tiene que verificar su identidad antes de respaldarte", 409);
  }
  return garanteId;
}

export type Garante = { id: string; origen: "family" | "invitation" };

/**
 * Garante de una solicitud nueva: el elegido desde la familia si viene uno;
 * si no, el de la última invitación aceptada; si no hay, ninguno.
 */
export async function elegirGarante(user: Usuario, garanteId?: string): Promise<Garante | null> {
  if (garanteId) return { id: await garanteDeFamilia(user, garanteId), origen: "family" };
  const porInvitacion = await garantePorInvitacion(user.id);
  return porInvitacion ? { id: porInvitacion, origen: "invitation" } : null;
}
