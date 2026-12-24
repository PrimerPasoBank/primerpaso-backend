// Una ronda del lector único: lee lo nuevo de la red, guarda los movimientos
// de nuestras cuentas, confirma los envíos que ya están en la red, deja los
// eventos para los demás módulos y recién entonces avanza el cursor.
//
// Repetir una ronda (por un corte o porque corren dos lectores) no duplica
// nada: los movimientos y los eventos tienen clave única, cerrar un envío es
// atómico y el cursor solo avanza si nadie lo movió.
import "server-only";
import { leerEventosUsdc, type EventoUsdc } from "@/lib/cadena/lector";
import { registrarEventos, type EventoModulo } from "@/lib/comun/eventos";
import { asignarMovimientos, type FilaMovimiento } from "@/lib/pagos/asignar";
import { cargarDeSupabase, crearDirectorio } from "@/lib/pagos/directorio";
import { pendientesPorHash, type Envio } from "@/lib/pagos/repositorio";
import { confirmarDesdeRed } from "@/lib/pagos/transferencias";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const CURSOR_USDC = "usdc";

export type DepsLector = {
  leerCursor(): Promise<string | null>;
  leerRed(cursor: string | null): Promise<{ eventos: EventoUsdc[]; cursor: string | null; hasta: number; alDia: boolean }>;
  cuentas(): Promise<ReadonlyMap<string, string>>;
  guardarMovimientos(filas: FilaMovimiento[]): Promise<void>;
  pendientesPorHash(hashes: string[]): Promise<Envio[]>;
  confirmar(e: Envio): Promise<boolean>;
  registrarEventos(eventos: EventoModulo[]): Promise<void>;
  /** false si otro lector movió el cursor mientras tanto. */
  guardarCursor(previo: string | null, nuevo: string | null, ledger: number): Promise<boolean>;
};

export type Ronda = { movimientos: number; confirmados: number; hasta: number; alDia: boolean; cursorGuardado: boolean };

/** Eventos que dejan los movimientos de entrada: cada uno una sola vez. */
export function eventosDeEntradas(filas: FilaMovimiento[]): EventoModulo[] {
  return filas
    .filter((f) => f.direction === "in")
    .map((f) => ({
      tipo: "movimiento_recibido",
      modulo: "pagos",
      clave: `mov:${f.event_id}:${f.address}`,
      datos: { profile_id: f.profile_id, stroops: String(f.amount_stroops), de: f.counterparty, tx_hash: f.tx_hash },
    }));
}

export async function procesarRonda(d: DepsLector): Promise<Ronda> {
  const previo = await d.leerCursor();
  const { eventos, cursor, hasta, alDia } = await d.leerRed(previo);
  const filas = asignarMovimientos(eventos, await d.cuentas());
  if (filas.length) await d.guardarMovimientos(filas);

  // Un envío de la app aparece como salida: se confirma sin esperar a la app.
  const salientes = [...new Set(filas.filter((f) => f.direction === "out").map((f) => f.tx_hash))];
  let confirmados = 0;
  for (const e of await d.pendientesPorHash(salientes)) if (await d.confirmar(e)) confirmados++;
  const entradas = eventosDeEntradas(filas);
  if (entradas.length) await d.registrarEventos(entradas);

  // Al final: si algo de lo anterior falló, la ronda se repite desde el mismo punto.
  const cursorGuardado = cursor === previo || (await d.guardarCursor(previo, cursor, hasta));
  return { movimientos: filas.length, confirmados, hasta, alDia, cursorGuardado };
}

/** Las dependencias reales: Stellar RPC y Supabase. */
export function depsReales(): DepsLector {
  const db = supabaseAdmin();
  const directorio = crearDirectorio(cargarDeSupabase);
  const fallo = (que: string, error: { message: string }) => new Error(`[lector] ${que}: ${error.message}`);
  return {
    async leerCursor() {
      const { data, error } = await db.from("chain_cursors").select("cursor").eq("name", CURSOR_USDC).maybeSingle();
      if (error) throw fallo("leer el cursor", error);
      return data?.cursor ?? null;
    },
    leerRed: (cursor) => leerEventosUsdc(cursor),
    cuentas: () => directorio.cuentas(),
    async guardarMovimientos(filas) {
      const { error } = await db.from("account_movements").upsert(filas, { onConflict: "event_id,address", ignoreDuplicates: true });
      if (error) throw fallo("guardar movimientos", error);
    },
    pendientesPorHash,
    confirmar: confirmarDesdeRed,
    registrarEventos,
    async guardarCursor(previo, nuevo, ledger) {
      const fila = { cursor: nuevo, ledger, updated_at: new Date().toISOString() };
      if (previo === null) {
        // Primera vez: si otro lector ya creó la fila, gana el suyo.
        const { error } = await db.from("chain_cursors").insert({ name: CURSOR_USDC, ...fila });
        if (!error) return true;
        if (error.code !== "23505") throw fallo("crear el cursor", error);
        return false;
      }
      const { data, error } = await db.from("chain_cursors").update(fila).eq("name", CURSOR_USDC).eq("cursor", previo).select("name");
      if (error) throw fallo("guardar el cursor", error);
      return data.length > 0;
    },
  };
}
