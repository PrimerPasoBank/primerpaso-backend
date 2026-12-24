// Eventos entre módulos (tabla `eventos`): lo que un módulo le avisa a otro.
// Cada hecho tiene una clave única, así que registrarlo dos veces no lo duplica.
import "server-only";
import type { Json } from "@/lib/database.types";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type EventoModulo = { tipo: string; modulo: string; clave: string; datos: Json };

export async function registrarEventos(eventos: EventoModulo[]): Promise<void> {
  if (!eventos.length) return;
  const { error } = await supabaseAdmin().from("eventos").upsert(eventos, { onConflict: "clave", ignoreDuplicates: true });
  if (error) throw new Error(`No se pudieron registrar los eventos: ${error.message}`);
}
