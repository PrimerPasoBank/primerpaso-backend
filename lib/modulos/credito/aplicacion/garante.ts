// Elegir garante desde la familia: sin código, porque la familia ya se
// aceptó entre las dos personas. El código sigue para quien no tiene cuenta.
import "server-only";
import { ErrorApi } from "@/lib/comun/api";
import type { Usuario } from "@/lib/seguridad/auth";
import { garantePorInvitacion, identidadDe } from "@/lib/modulos/credito/adaptadores/repositorio";
import { familiaDe, miembrosDe } from "@/lib/modulos/familia/adaptadores/repositorio";
import { motivoParaNoRespaldar } from "@/lib/modulos/familia/dominio/familia";

/**
 * Comprueba que `garanteId` puede respaldar a la persona desde su familia y
 * devuelve su id. Como con una invitación, quien respalda necesita haber
 * enviado su identidad (y que no esté rechazada).
 */
export async function garanteDeFamilia(user: Usuario, garanteId: string): Promise<string> {
  const familia = await familiaDe(user.id);
  const motivo = motivoParaNoRespaldar(familia ? await miembrosDe(familia.id) : [], user.id, garanteId);
  if (motivo) throw new ErrorApi(motivo, 409);
  const identidad = await identidadDe(garanteId);
  if (!identidad || identidad === "draft" || identidad === "rejected") {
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
