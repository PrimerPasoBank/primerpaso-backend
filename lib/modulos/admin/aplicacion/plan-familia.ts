// Uso del plan Familia en un mes, para que el admin sepa cuándo puede empezar
// a cobrarlo (lib/negocio/planes.ts). La cuenta la hace la base en una consulta.
import "server-only";
import { ErrorApi } from "@/lib/comun/api";
import { PLAN_FAMILIA, listoParaCobrar, usoDelMes } from "@/lib/negocio/planes";
import { rangoDelMes } from "@/lib/pagos/filtros-movimientos";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type UsoPlanFamilia = {
  mes: string;
  familias: number;
  activas: number;
  /** Porcentaje de familias activas, con un decimal. */
  uso: number;
  umbral: number;
  minimoDeFamilias: number;
  listo: boolean;
  precioCentavos: number;
};

export async function usoDelPlanFamilia(mes: string): Promise<UsoPlanFamilia> {
  const { desde, hasta } = rangoDelMes(mes);
  const { data, error } = await supabaseAdmin().rpc("uso_familias", { p_desde: desde, p_hasta: hasta });
  if (error || !data?.[0]) throw new ErrorApi("No pudimos calcular el uso del plan Familia. Intenta de nuevo", 503);
  const u = { familias: data[0].familias, activas: data[0].activas };
  return {
    mes,
    ...u,
    uso: usoDelMes(u),
    umbral: PLAN_FAMILIA.umbralDeUso,
    minimoDeFamilias: PLAN_FAMILIA.minimoDeFamilias,
    listo: listoParaCobrar(u),
    precioCentavos: PLAN_FAMILIA.centavos,
  };
}
