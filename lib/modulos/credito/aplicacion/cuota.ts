// La próxima cuota del cliente, para mostrarla en el Inicio.
import "server-only";
import type { Usuario } from "@/lib/seguridad/auth";
import { cuotasSinPagar } from "@/lib/modulos/credito/adaptadores/repositorio";
import { proximaCuota, type ProximaCuota } from "@/lib/modulos/credito/dominio/cuota";

/**
 * null si no tiene préstamos activos o ya pagó todo. Si la base falla también
 * devuelve null: la cuota acompaña al saldo, no debe tumbar el Inicio.
 */
export async function proximaCuotaDe(user: Usuario, ahora = new Date()): Promise<ProximaCuota | null> {
  try {
    return proximaCuota(await cuotasSinPagar(user.id), ahora);
  } catch {
    return null;
  }
}
