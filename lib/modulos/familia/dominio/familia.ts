// Reglas de la familia, sin red ni base.
import { dinero } from "@/lib/comun/format";
import { PLAN_FAMILIA } from "@/lib/negocio/planes";

export type Rol = "owner" | "member";
export type EstadoMiembro = "invited" | "active";
export type Miembro = {
  profile_id: string;
  role: Rol | string;
  status: EstadoMiembro | string;
  joined_at: string | null;
  created_at: string;
  /** Cuánto puede pedir en un mes (lo pone el dueño). null: sin límite. */
  monthly_limit_stroops?: number | null;
};

/** Personas por familia, contando al dueño (el plan Familia es "hasta 5"). */
export const MAXIMO_MIEMBROS = PLAN_FAMILIA.personas;
/** Pedidos de dinero abiertos que una persona puede tener a la vez. */
export const MAXIMO_PEDIDOS = 10;

export const activos = (m: Miembro[]) => m.filter((x) => x.status === "active");
export const invitados = (m: Miembro[]) => m.filter((x) => x.status === "invited");

/** Nombre de la familia: sin espacios de más, entre 1 y 40 caracteres. */
export function nombreDeFamilia(texto: string): string | null {
  const n = texto.trim().replace(/\s+/g, " ");
  return n.length >= 1 && n.length <= 40 ? n : null;
}

const capital = (p: string) => p.charAt(0).toLocaleUpperCase("es") + p.slice(1).toLocaleLowerCase("es");

/**
 * "Familia Rojas" a partir del nombre completo, para no empezar con el campo
 * vacío. En Bolivia el nombre suele ser "nombres + paterno + materno": con tres
 * palabras o más se toma la penúltima; con dos, la última. null si no hay
 * apellido o el resultado no sería un nombre válido.
 */
export function nombreSugerido(nombreCompleto: string | null): string | null {
  const partes = (nombreCompleto ?? "").trim().split(/\s+/).filter(Boolean);
  if (partes.length < 2) return null;
  const apellido = partes.length >= 3 ? partes[partes.length - 2] : partes[1];
  return nombreDeFamilia(`Familia ${capital(apellido)}`);
}

/**
 * Motivo por el que no se puede invitar a esa persona, o null. Las
 * invitaciones pendientes cuentan: no se invita a más de los que caben.
 */
export function motivoParaNoInvitar(miembros: Miembro[], quien: string, invitado: string): string | null {
  const yo = miembros.find((m) => m.profile_id === quien && m.status === "active");
  if (!yo) return "No estás en esta familia";
  if (yo.role !== "owner") return "Solo quien creó la familia puede invitar. Pídele que invite a esa persona";
  if (invitado === quien) return "Ya estás en tu familia";
  const ya = miembros.find((m) => m.profile_id === invitado);
  if (ya) return ya.status === "active" ? "Esa persona ya está en tu familia" : "Ya invitaste a esa persona. Espera a que acepte";
  if (miembros.length >= MAXIMO_MIEMBROS) return `Tu familia ya tiene ${MAXIMO_MIEMBROS} personas, contando las invitaciones. Quita a alguien o cancela una invitación para sumar a otra`;
  return null;
}

/** Motivo por el que no se puede quitar a esa persona (o cancelar su invitación). */
export function motivoParaNoQuitar(miembros: Miembro[], quien: string, quitado: string): string | null {
  const yo = miembros.find((m) => m.profile_id === quien && m.status === "active");
  if (!yo || yo.role !== "owner") return "Solo quien creó la familia puede quitar a alguien";
  if (quitado === quien) return "Para irte, usa Salir de la familia";
  if (!miembros.some((m) => m.profile_id === quitado)) return "Esa persona no está en tu familia";
  return null;
}

/** Solo se pide dinero a un miembro activo de la propia familia, no a uno mismo. */
export function motivoParaNoPedir(miembros: Miembro[], quien: string, pagador: string): string | null {
  if (!miembros.some((m) => m.profile_id === quien && m.status === "active")) return "Crea tu familia para pedir dinero";
  if (pagador === quien) return "No puedes pedirte dinero a ti";
  if (!miembros.some((m) => m.profile_id === pagador && m.status === "active")) return "Solo puedes pedir dinero a alguien de tu familia";
  return null;
}

/** Largo máximo del motivo al rechazar un pedido (lo cuida también la base). */
export const MAXIMO_MOTIVO = 140;

/** Motivo al rechazar un pedido, sin espacios de más. Vacío: sin motivo. */
export function motivoDeRechazo(texto: string | null | undefined): string | null {
  const limpio = (texto ?? "").trim().replace(/\s+/g, " ").slice(0, MAXIMO_MOTIVO).trim();
  return limpio || null;
}

/** Motivo por el que no se puede pasar la administración a esa persona, o null. */
export function motivoParaNoPasar(miembros: Miembro[], quien: string, nuevo: string): string | null {
  if (!miembros.some((m) => m.profile_id === quien && m.role === "owner")) return "Solo quien administra la familia puede pasar la administración";
  if (nuevo === quien) return "Ya administras la familia";
  const m = miembros.find((x) => x.profile_id === nuevo);
  if (!m) return "Esa persona no está en tu familia";
  if (m.status !== "active") return "Esa persona todavía no aceptó tu invitación a la familia";
  return null;
}

/** Motivo por el que no se puede poner un límite a esa persona, o null. */
export function motivoParaNoLimitar(miembros: Miembro[], quien: string, miembro: string): string | null {
  if (!miembros.some((m) => m.profile_id === quien && m.role === "owner")) return "Solo quien administra la familia puede poner límites";
  if (miembro === quien) return "Quien administra la familia no tiene límite";
  const m = miembros.find((x) => x.profile_id === miembro);
  if (!m) return "Esa persona no está en tu familia";
  if (m.status !== "active") return "Esa persona todavía no aceptó tu invitación a la familia";
  return null;
}

/**
 * Motivo por el que un pedido pasa el límite mensual del miembro, o null.
 * `pedido` es lo que ya pidió este mes (abierto o pagado).
 */
export function motivoPorLimite(d: { limite: bigint | null; pedido: bigint; monto: bigint }): string | null {
  if (d.limite === null || d.pedido + d.monto <= d.limite) return null;
  const queda = d.limite - d.pedido;
  const base = `Tu familia te puso un límite de ${dinero(d.limite)} al mes para pedir`;
  return queda > 0n ? `${base}. Este mes te quedan ${dinero(queda)}` : `${base} y ya lo usaste. Se renueva el 1 del mes que viene`;
}

/** El límite de un miembro lo ven el dueño y ese miembro, si tiene uno. */
export function puedeVerLimite(miembros: Miembro[], yo: string, m: Miembro): boolean {
  if (!m.monthly_limit_stroops) return false;
  return m.profile_id === yo || miembros.some((x) => x.profile_id === yo && x.role === "owner");
}

/** Motivo por el que no se puede pedir otra vez: demasiados pedidos abiertos. */
export function motivoPorPedidosAbiertos(abiertos: number): string | null {
  return abiertos >= MAXIMO_PEDIDOS ? `Tienes ${MAXIMO_PEDIDOS} pedidos abiertos. Espera a que te respondan o cancela alguno` : null;
}

/** Mensaje para cada respuesta de salir_de_familia. */
export function motivoAlSalir(resultado: string): string | null {
  switch (resultado) {
    case "ok":
      return null;
    case "debe_pasar":
      return "Antes de salir, elige quién va a administrar la familia";
    default:
      return "Ya no estás en esa familia";
  }
}

/** Mensaje para cada respuesta de aceptar_familia. */
export function motivoAlAceptar(resultado: string): string | null {
  switch (resultado) {
    case "ok":
      return null;
    case "ya_en_otra":
      return "Ya estás en una familia. Sal de ella para unirte a otra";
    case "llena":
      return `Esa familia ya está completa (${MAXIMO_MIEMBROS} personas). Puedes crear la tuya o pedir que te hagan lugar`;
    default:
      return "Esta invitación ya no existe";
  }
}

/**
 * Motivo por el que esa persona no puede ser garante desde la familia, o null.
 * Debe ser un miembro activo (no una invitación) y no uno mismo. Que tenga la
 * identidad verificada lo revisa la aplicación, que lee la base.
 */
export function motivoParaNoRespaldar(miembros: Miembro[], quien: string, garante: string): string | null {
  if (!miembros.some((m) => m.profile_id === quien && m.status === "active")) return "Únete a una familia para elegir a tu garante desde ella";
  if (garante === quien) return "No puedes ser tu propio garante";
  const m = miembros.find((x) => x.profile_id === garante);
  if (!m) return "Esa persona no está en tu familia";
  if (m.status !== "active") return "Esa persona todavía no aceptó tu invitación a la familia";
  return null;
}
