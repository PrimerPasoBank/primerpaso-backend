// Resumen del mes en Movimientos: cuánto entró, cuánto salió y la diferencia.
import "server-only";
import { ErrorApi } from "@/lib/comun/api";
import { medir } from "@/lib/comun/tiempos";
import { rangoDelMes } from "@/lib/pagos/filtros-movimientos";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Montos en stroops como texto: un bigint no viaja en JSON. */
export type ResumenMes = { mes: string; entro: string; salio: string; diferencia: string; cantidad: number };

export async function resumenDelMes(perfilId: string, mes: string): Promise<ResumenMes> {
  const { desde, hasta } = rangoDelMes(mes);
  const { data, error } = await medir("base", async () =>
    supabaseAdmin().rpc("resumen_movimientos", { p_perfil: perfilId, p_desde: desde, p_hasta: hasta }),
  );
  if (error || !data?.[0]) throw new ErrorApi("No pudimos calcular el resumen del mes. Intenta de nuevo", 503);
  const entro = BigInt(data[0].entro);
  const salio = BigInt(data[0].salio);
  return { mes, entro: String(entro), salio: String(salio), diferencia: String(entro - salio), cantidad: data[0].cantidad };
}
