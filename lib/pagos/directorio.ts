// Directorio de nuestras cuentas (dirección → perfil) en la memoria del lector.
// Al empezar carga todas; después pide solo las nuevas, y cada tanto vuelve a
// cargar todo para enterarse de cuentas desvinculadas.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type FilaCuenta = { address: string; profile_id: string; created_at: string };
/** Cuentas creadas después de `desde` (todas si es null), en orden de creación. */
export type CargarCuentas = (desde: string | null) => Promise<FilaCuenta[]>;

export function crearDirectorio(cargar: CargarCuentas, { recargaMs = 10 * 60_000, ahora = Date.now } = {}) {
  let cuentas = new Map<string, string>();
  let ultima: string | null = null;
  let cargadoEn = -Infinity;

  const agregar = (filas: FilaCuenta[], destino: Map<string, string>) => {
    for (const f of filas) {
      destino.set(f.address, f.profile_id);
      if (!ultima || f.created_at > ultima) ultima = f.created_at;
    }
  };

  return {
    /** Las cuentas al día. Una cuenta recién creada aparece en la siguiente llamada. */
    async cuentas(): Promise<ReadonlyMap<string, string>> {
      if (ahora() - cargadoEn >= recargaMs) {
        const todas = new Map<string, string>();
        ultima = null;
        agregar(await cargar(null), todas);
        cuentas = todas;
        cargadoEn = ahora();
      } else {
        agregar(await cargar(ultima), cuentas);
      }
      return cuentas;
    },
  };
}

const PAGINA = 1000;

/** Carga desde Supabase, de a mil (el máximo que devuelve por consulta). */
export const cargarDeSupabase: CargarCuentas = async (desde) => {
  const filas: FilaCuenta[] = [];
  for (let i = 0; ; i += PAGINA) {
    let q = supabaseAdmin().from("wallets").select("address, profile_id, created_at").order("created_at").order("address");
    if (desde) q = q.gt("created_at", desde);
    const { data, error } = await q.range(i, i + PAGINA - 1);
    if (error) throw new Error(`No se pudo leer el directorio de cuentas: ${error.message}`);
    filas.push(...data);
    if (data.length < PAGINA) return filas;
  }
};
