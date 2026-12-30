// El admin cambia cuántos cobros abiertos puede tener una persona a la vez.
// Vive en platform_settings: se lee con la caché de 30 s de ajustes() y se
// olvida al cambiarlo.
import "server-only";
import { z } from "zod";
import { auditar } from "@/lib/comun/api";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ajustes, olvidarAjustes } from "@/lib/modulos/credito/adaptadores/ajustes";

const FUERA = "El máximo va de 1 a 200 cobros abiertos";
export const cambioDeMaximo = z.object({
  maximo: z.coerce.number({ error: FUERA }).int(FUERA).min(1, FUERA).max(200, FUERA),
});

export async function maximoCobrosAbiertos(): Promise<number> {
  return (await ajustes()).maximo_cobros_abiertos;
}

/** Guarda el máximo nuevo y deja el anterior y el nuevo en audit_logs. */
export async function cambiarMaximoCobros(adminId: string, maximo: number): Promise<number> {
  const antes = await maximoCobrosAbiertos();
  const { data, error } = await supabaseAdmin()
    .from("platform_settings")
    .update({ maximo_cobros_abiertos: maximo })
    .eq("id", true)
    .select("maximo_cobros_abiertos")
    .single();
  if (error || !data) throw new Error(`No se pudo guardar el máximo de cobros: ${error?.message ?? "sin fila"}`);
  olvidarAjustes();
  await auditar(adminId, "open_requests_max_changed", "platform_settings", null, { antes, despues: data.maximo_cobros_abiertos });
  return data.maximo_cobros_abiertos;
}
