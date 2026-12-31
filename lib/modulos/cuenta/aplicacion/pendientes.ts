// Lo que la persona tiene que hacer, para mostrarlo arriba en el Inicio:
// pedidos de dinero por pagar, invitaciones a una familia, su identidad si la rechazaron o está en
// revisión, y si su cuenta todavía no usa passkey. La próxima cuota va aparte
// (proximaCuota) porque ya la trae el resumen.
import "server-only";
import type { Usuario } from "@/lib/seguridad/auth";
import { pedidosPorPagar, type Pedido } from "@/lib/modulos/familia/aplicacion/pedidos";
import { invitacionesParaMi, type MiFamilia } from "@/lib/modulos/familia/aplicacion/familia";
import { StrKey } from "@stellar/stellar-sdk";

export type Pendientes = {
  pedidos: Pedido[];
  /** Invitaciones a una familia, para aceptar o rechazar desde el Inicio. */
  invitaciones: MiFamilia["invitaciones"];
  identidad: "rechazada" | "en_revision" | null;
  /** Cuenta anterior (G…): conviene crear la de passkey. */
  sinPasskey: boolean;
};

const IDENTIDAD: Partial<Record<NonNullable<Usuario["kycStatus"]>, Pendientes["identidad"]>> = {
  rejected: "rechazada",
  pending: "en_revision",
};

export async function pendientesDe(user: Usuario, ahora = new Date()): Promise<Pendientes> {
  // Si los pedidos o las invitaciones fallan, el Inicio sigue: no es lo principal.
  const [pedidos, invitaciones] = await Promise.all([
    pedidosPorPagar(user, ahora).catch(() => []),
    invitacionesParaMi(user).catch(() => []),
  ]);
  return {
    pedidos,
    invitaciones,
    identidad: (user.kycStatus && IDENTIDAD[user.kycStatus]) ?? null,
    sinPasskey: !!user.wallet && !StrKey.isValidContract(user.wallet),
  };
}
