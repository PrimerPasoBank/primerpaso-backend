// Resumen de la pantalla Cobrar: lo cobrado en un mes y lo que sigue abierto.
import "server-only";
import { medir } from "@/lib/comun/tiempos";
import { rangoDelMes } from "@/lib/pagos/filtros-movimientos";
import { resumen } from "@/lib/modulos/cobros/adaptadores/repositorio";

/** Montos en stroops como texto: un bigint no viaja en JSON. */
export type ResumenCobros = { mes: string; cobrado: string; pagos: number; abiertos: number; porCobrar: string };

export async function resumenDeCobros(perfilId: string, mes: string): Promise<ResumenCobros> {
  const { desde, hasta } = rangoDelMes(mes);
  const r = await medir("base", () => resumen(perfilId, desde, hasta));
  return { mes, cobrado: String(BigInt(r.cobrado)), pagos: r.pagos, abiertos: r.abiertos, porCobrar: String(BigInt(r.por_cobrar)) };
}
