// Limitador de intentos detrás de una interfaz: hoy cuenta en Postgres; con
// mucho tráfico se cambia por Redis sin tocar las rutas.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";

export interface Limitador {
  /** Suma un intento a `clave`. true si sigue dentro de `max` en la ventana. */
  sumar(clave: string, max: number, ventanaSegundos: number): Promise<boolean>;
}

/** Cuenta en Postgres (función auth_rate_limit_hit, migración 0004). */
export const limitadorPostgres: Limitador = {
  async sumar(clave, max, ventanaSegundos) {
    const { data, error } = await supabaseAdmin().rpc("auth_rate_limit_hit", {
      p_key: clave,
      p_max: max,
      p_window_seconds: ventanaSegundos,
    });
    if (error) throw new Error(error.message);
    return data !== false;
  },
};

/** Cuenta en la memoria del proceso: solo para pruebas o un único servidor. */
export function limitadorEnMemoria(ahora = Date.now): Limitador {
  const ventanas = new Map<string, { desde: number; n: number }>();
  return {
    async sumar(clave, max, ventanaSegundos) {
      const t = ahora();
      const v = ventanas.get(clave);
      if (!v || t - v.desde >= ventanaSegundos * 1000) {
        ventanas.set(clave, { desde: t, n: 1 });
        return 1 <= max;
      }
      v.n++;
      return v.n <= max;
    },
  };
}

let actual: Limitador = limitadorPostgres;
/** El limitador en uso. */
export const limitador = () => actual;
/** Cambia el limitador (pruebas, o Redis cuando haga falta). */
export function usarLimitador(l: Limitador) {
  actual = l;
}
