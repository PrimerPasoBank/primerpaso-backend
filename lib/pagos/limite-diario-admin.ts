// El admin cambia el límite de envío de 24 horas. Vive en platform_settings:
// se lee con la caché de 30 s de ajustes() y se olvida al cambiarlo.
import "server-only";
import { z } from "zod";
import { auditar } from "@/lib/comun/api";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ajustes, olvidarAjustes } from "@/lib/modulos/credito/adaptadores/ajustes";

export const cambioDeLimite = z.object({
  usd: z.coerce
    .number()
    .min(1, "El límite va de $ 1 a $ 1.000.000")
    .max(1_000_000, "El límite va de $ 1 a $ 1.000.000")
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Usa hasta 2 decimales"),
});

export async function limiteDiarioUsd(): Promise<number> {
  return Number((await ajustes()).limite_diario_envio_usd);
}

/** Guarda el límite nuevo y deja el anterior y el nuevo en audit_logs. */
export async function cambiarLimiteDiario(adminId: string, usd: number): Promise<number> {
  const antes = await limiteDiarioUsd();
  const { data, error } = await supabaseAdmin()
    .from("platform_settings")
    .update({ limite_diario_envio_usd: usd })
    .eq("id", true)
    .select("limite_diario_envio_usd")
    .single();
  if (error || !data) throw new Error(`No se pudo guardar el límite: ${error?.message ?? "sin fila"}`);
  olvidarAjustes();
  const despues = Number(data.limite_diario_envio_usd);
  await auditar(adminId, "daily_send_limit_changed", "platform_settings", null, { antes, despues });
  return despues;
}
