// Resumen del mes de la familia (beneficio del plan Familia): lo que se movió
// entre sus miembros y sus pedidos. Solo totales: no muestra el saldo de nadie.
import "server-only";
import { ErrorApi } from "@/lib/comun/api";
import type { Usuario } from "@/lib/seguridad/auth";
import { familiaDe, resumenDelMes } from "@/lib/modulos/familia/adaptadores/repositorio";
import { rangoDelMes } from "@/lib/pagos/filtros-movimientos";

export type ResumenFamilia = { mes: string; envios: number; movido: string; pedidos: number; pagados: number; rechazados: number };

export async function resumenDeFamilia(user: Pick<Usuario, "id">, mes: string): Promise<ResumenFamilia> {
  const familia = await familiaDe(user.id);
  if (!familia) throw new ErrorApi("Todavía no estás en una familia", 404);
  const { desde, hasta } = rangoDelMes(mes);
  const r = await resumenDelMes(familia.id, desde, hasta);
  return { mes, envios: r.envios, movido: String(r.movido), pedidos: r.pedidos, pagados: r.pagados, rechazados: r.rechazados };
}
