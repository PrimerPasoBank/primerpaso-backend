// Leer y cambiar la cotización USD→Bs. Vive en platform_settings, así que se
// lee con la misma caché de 30 s que los parámetros del crédito.
import "server-only";
import { auditar, ErrorApi } from "@/lib/comun/api";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ajustes, olvidarAjustes } from "@/lib/modulos/credito/adaptadores/ajustes";
import { cotizacionDe, type CambioDeCotizacion, type Cotizacion } from "../dominio/cotizacion";

export async function cotizacionVigente(): Promise<Cotizacion> {
  return cotizacionDe(await ajustes());
}

/** Solo el admin. Guarda la cifra anterior y la nueva en audit_logs. */
export async function cambiarCotizacion(adminId: string, c: CambioDeCotizacion, ahora = new Date()): Promise<Cotizacion> {
  const antes = await cotizacionVigente();
  const { data, error } = await supabaseAdmin()
    .from("platform_settings")
    .update({ bob_por_usd: c.bobPorUsd, bob_fuente: c.fuente, bob_actualizado: ahora.toISOString() })
    .eq("id", true)
    .select("bob_por_usd, bob_fuente, bob_actualizado")
    .single();
  if (error || !data) throw new Error(`No se pudo guardar la cotización: ${error?.message ?? "sin fila"}`);
  olvidarAjustes();
  const despues = cotizacionDe(data);
  await auditar(adminId, "exchange_rate_changed", "platform_settings", null, { antes, despues });
  if (despues.bobPorUsd !== c.bobPorUsd.toFixed(4)) throw new ErrorApi("La cotización no quedó como la enviaste. Revísala", 409);
  return despues;
}
