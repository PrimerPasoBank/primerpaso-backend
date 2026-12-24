// Acceso a la base para los envíos.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ErrorApi } from "@/lib/comun/api";
import type { Tables, TablesInsert } from "@/lib/database.types";

export type Envio = Tables<"transfers">;
export type Persona = { id: string; handle: string; nombre: string; wallet: string | null };

const sinBase = () => new ErrorApi("No pudimos consultar tus datos. Intenta de nuevo en un momento", 503);

/** Cliente con ese @usuario exacto. Las cuentas del equipo no reciben envíos. */
export async function buscarPorHandle(handle: string): Promise<Persona | null> {
  const db = supabaseAdmin();
  const { data, error } = await db.from("profiles").select("id, full_name, role").eq("handle", handle).maybeSingle();
  if (error) throw sinBase();
  if (!data || data.role === "operator" || data.role === "admin") return null;
  const wallet = await db.from("wallets").select("address").eq("profile_id", data.id).eq("is_primary", true).limit(1).maybeSingle();
  if (wallet.error) throw sinBase();
  return { id: data.id, handle, nombre: data.full_name?.trim() || `@${handle}`, wallet: wallet.data?.address ?? null };
}

async function uno(senderId: string, columna: "id" | "client_key", valor: string): Promise<Envio | null> {
  const { data, error } = await supabaseAdmin().from("transfers").select("*").eq("sender_id", senderId).eq(columna, valor).maybeSingle();
  if (error) throw sinBase();
  return data;
}
export const porId = (senderId: string, id: string) => uno(senderId, "id", id);
export const porClave = (senderId: string, clave: string) => uno(senderId, "client_key", clave);

/** Guarda el envío; si otro pedido con la misma clave ganó, devuelve ese. */
export async function crear(fila: TablesInsert<"transfers">): Promise<Envio> {
  const { data, error } = await supabaseAdmin().from("transfers").insert(fila).select("*").single();
  if (!error) return data;
  const previo = error.code === "23505" ? await porClave(fila.sender_id, fila.client_key) : null;
  if (previo) return previo;
  throw sinBase();
}

/** Envíos pendientes con alguno de esos hashes (los que el lector vio en la red). */
export async function pendientesPorHash(hashes: string[]): Promise<Envio[]> {
  if (!hashes.length) return [];
  const { data, error } = await supabaseAdmin().from("transfers").select("*").in("tx_hash", hashes).eq("status", "pending");
  if (error) throw sinBase();
  return data;
}

/** Nombre para mostrar y @usuario de un perfil. */
export async function perfilDe(id: string): Promise<{ nombre: string; handle: string | null }> {
  const { data, error } = await supabaseAdmin().from("profiles").select("full_name, handle").eq("id", id).maybeSingle();
  if (error) throw sinBase();
  return { nombre: data?.full_name?.trim() || `@${data?.handle ?? "alguien"}`, handle: data?.handle ?? null };
}

/** Cierra un envío pendiente. false si otro pedido ya lo cerró. */
export async function cerrar(id: string, status: "confirmed" | "failed"): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("transfers")
    .update({ status, confirmed_at: status === "confirmed" ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");
  // El dinero pudo haberse movido: no se dice lo contrario.
  if (error) throw new ErrorApi("No pudimos actualizar el envío. Revisa tus movimientos antes de repetirlo", 503);
  return data.length > 0;
}
