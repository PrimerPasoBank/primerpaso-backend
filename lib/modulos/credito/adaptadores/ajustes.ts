// Parámetros del negocio (platform_settings). Se leen en cada simulación y
// cada solicitud y cambian pocas veces al año: se guardan 30 segundos en cada
// servidor. Al cambiarlos, el servidor que los cambió los olvida al instante;
// los demás, a más tardar en 30 segundos.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ErrorApi } from "@/lib/comun/api";
import { cacheUnica } from "@/lib/comun/cache";
import type { Tables } from "@/lib/database.types";

export type Ajustes = Tables<"platform_settings">;

const cache = cacheUnica(
  async (): Promise<Ajustes> => {
    const { data, error } = await supabaseAdmin().from("platform_settings").select("*").eq("id", true).single();
    if (error || !data) throw new ErrorApi("Parámetros no disponibles", 503);
    return data;
  },
  { ms: 30_000 },
);

export const ajustes = () => cache.leer();
export const olvidarAjustes = () => cache.olvidar();
