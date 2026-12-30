// Acceso a la base para los cobros. Solo el servidor escribe: el cliente
// nunca toca payment_requests directo (RLS solo le deja leer los suyos).
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ErrorApi } from "@/lib/comun/api";
import type { TablesInsert } from "@/lib/database.types";
import type { Cobro } from "@/lib/modulos/cobros/dominio/cobro";

const sinBase = () => new ErrorApi("No pudimos consultar tus cobros. Intenta de nuevo en un momento", 503);

/** null si el código ya existía (se genera otro). */
export async function insertar(fila: TablesInsert<"payment_requests">): Promise<Cobro | null> {
  const { data, error } = await supabaseAdmin().from("payment_requests").insert(fila).select("*").single();
  if (!error) return data;
  if (error.code === "23505") return null;
  throw sinBase();
}

export async function porCodigo(code: string): Promise<Cobro | null> {
  const { data, error } = await supabaseAdmin().from("payment_requests").select("*").eq("code", code).maybeSingle();
  if (error) throw sinBase();
  return data;
}

/** Los cobros de una persona, del más nuevo al más viejo. */
export async function deCobrador(collectorId: string, limite = 50): Promise<Cobro[]> {
  const { data, error } = await supabaseAdmin()
    .from("payment_requests")
    .select("*")
    .eq("collector_id", collectorId)
    .order("created_at", { ascending: false })
    .limit(limite);
  if (error) throw sinBase();
  return data;
}

/** Cobros abiertos y sin vencer de una persona. */
export async function abiertos(collectorId: string, ahora: Date): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from("payment_requests")
    .select("id", { count: "exact", head: true })
    .eq("collector_id", collectorId)
    .eq("status", "open")
    .gt("expires_at", ahora.toISOString());
  if (error) throw sinBase();
  return count ?? 0;
}

/** Cancela un cobro abierto de esa persona. false si ya no estaba abierto. */
export async function cancelar(id: string, collectorId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("payment_requests")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("collector_id", collectorId)
    .eq("status", "open")
    .select("id");
  if (error) throw sinBase();
  return data.length > 0;
}

/** Quién pagó cada cobro (por el envío que lo cerró). */
export async function pagadores(transferIds: string[]): Promise<Map<string, { nombre: string; handle: string | null }>> {
  const r = new Map<string, { nombre: string; handle: string | null }>();
  if (!transferIds.length) return r;
  const db = supabaseAdmin();
  const envios = await db.from("transfers").select("id, sender_id").in("id", transferIds);
  if (envios.error) throw sinBase();
  const ids = [...new Set(envios.data.map((e) => e.sender_id))];
  const perfiles = await db.from("profiles").select("id, full_name, handle").in("id", ids);
  if (perfiles.error) throw sinBase();
  const porId = new Map(perfiles.data.map((p) => [p.id, p]));
  for (const e of envios.data) {
    const p = porId.get(e.sender_id);
    r.set(e.id, { nombre: p?.full_name?.trim() || `@${p?.handle ?? "alguien"}`, handle: p?.handle ?? null });
  }
  return r;
}

/** Lo cobrado en [desde, hasta) y los cobros abiertos ahora, en una consulta. */
export async function resumen(collectorId: string, desde: string, hasta: string) {
  const { data, error } = await supabaseAdmin().rpc("resumen_cobros", { p_perfil: collectorId, p_desde: desde, p_hasta: hasta });
  if (error || !data?.[0]) throw new ErrorApi("No pudimos calcular lo cobrado del mes. Intenta de nuevo", 503);
  return data[0];
}
