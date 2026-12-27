// Lo que la persona tiene que hacer, para mostrarlo arriba en el Inicio:
// pedidos de dinero por pagar, su identidad si la rechazaron o está en
// revisión, y si su cuenta todavía no usa passkey. La próxima cuota va aparte
// (proximaCuota) porque ya la trae el resumen.
import "server-only";
import type { Usuario } from "@/lib/seguridad/auth";
import { pedidosPorPagar, type Pedido } from "@/lib/modulos/familia/aplicacion/pedidos";
import { StrKey } from "@stellar/stellar-sdk";

export type Pendientes = {
  pedidos: Pedido[];
  identidad: "rechazada" | "en_revision" | null;
  /** Cuenta anterior (G…): conviene crear la de passkey. */
  sinPasskey: boolean;
};

const IDENTIDAD: Partial<Record<NonNullable<Usuario["kycStatus"]>, Pendientes["identidad"]>> = {
  rejected: "rechazada",
  pending: "en_revision",
};

export async function pendientesDe(user: Usuario, ahora = new Date()): Promise<Pendientes> {
  // Si los pedidos fallan, el Inicio sigue: no es lo principal.
  const pedidos = await pedidosPorPagar(user, ahora).catch(() => []);
  return {
    pedidos,
    identidad: (user.kycStatus && IDENTIDAD[user.kycStatus]) ?? null,
    sinPasskey: !!user.wallet && !StrKey.isValidContract(user.wallet),
  };
}
