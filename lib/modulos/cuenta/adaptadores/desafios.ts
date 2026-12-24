// Desafíos de WebAuthn en la base: se guardan al pedir la passkey y se borran
// al usarse, así que cada uno sirve una sola vez.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { VENCE_DESAFIO_MS, type Proposito } from "../dominio/desafio";

export async function guardarDesafio(perfilId: string, proposito: Proposito, desafio: string, referencia?: string) {
  const { error } = await supabaseAdmin()
    .from("passkey_challenges")
    .insert({
      profile_id: perfilId,
      purpose: proposito,
      challenge: desafio,
      reference: referencia ?? null,
      expires_at: new Date(Date.now() + VENCE_DESAFIO_MS).toISOString(),
    });
  if (error) throw new Error(`No se pudo guardar el desafío: ${error.message}`);
}

/**
 * Usa el desafío: lo borra solo si es de esta persona, para esto y no venció.
 * Devuelve la referencia guardada, o null si no sirve (otro usuario, otro
 * propósito, vencido o ya usado).
 */
export async function usarDesafio(perfilId: string, proposito: Proposito, desafio: string): Promise<{ referencia: string | null } | null> {
  const { data, error } = await supabaseAdmin()
    .from("passkey_challenges")
    .delete()
    .eq("challenge", desafio)
    .eq("profile_id", perfilId)
    .eq("purpose", proposito)
    .gt("expires_at", new Date().toISOString())
    .select("reference");
  if (error) throw new Error(`No se pudo usar el desafío: ${error.message}`);
  return data?.length ? { referencia: data[0].reference } : null;
}
