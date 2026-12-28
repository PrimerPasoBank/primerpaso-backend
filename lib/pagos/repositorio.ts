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

export type WalletPropia = Pick<Tables<"wallets">, "address" | "kind" | "credential_id" | "public_key">;

/** La wallet principal de la persona, con lo necesario para firmar con passkey. */
export async function walletDe(perfilId: string): Promise<WalletPropia | null> {
  const { data, error } = await supabaseAdmin()
    .from("wallets")
    .select("address, kind, credential_id, public_key")
    .eq("profile_id", perfilId)
    .eq("is_primary", true)
    .limit(1)
    .maybeSingle();
  if (error) throw sinBase();
  return data;
}

/** Guarda el hash de la transacción de un envío todavía pendiente. */
export async function guardarHash(id: string, hash: string): Promise<void> {
  const { error } = await supabaseAdmin().from("transfers").update({ tx_hash: hash }).eq("id", id).eq("status", "pending");
  if (error) throw new ErrorApi("No pudimos guardar el envío. Revisa tus movimientos antes de repetirlo", 503);
}

/** La salida de dinero de este envío, si el lector ya la vio en la red. */
export async function salidaDe(e: Envio): Promise<{ tx_hash: string } | null> {
  const { data, error } = await supabaseAdmin()
    .from("account_movements")
    .select("tx_hash")
    .eq("address", e.sender_address)
    .eq("direction", "out")
    .eq("counterparty", e.recipient_address)
    .eq("amount_stroops", e.amount_stroops)
    .gte("occurred_at", e.created_at)
    .order("occurred_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw sinBase();
  return data;
}

export type Contacto = { handle: string; nombre: string };
const contacto = (r: { handle: string; full_name: string | null }): Contacto => ({
  handle: r.handle,
  nombre: r.full_name?.trim() || `@${r.handle}`,
});

/** Las últimas personas a las que `remitenteId` les envió (una vez cada una, la más reciente primero). */
export async function recientesDe(remitenteId: string, limite = 8): Promise<(Contacto & { ultimo: string })[]> {
  const { data, error } = await supabaseAdmin().rpc("destinatarios_recientes", { p_remitente: remitenteId, p_limite: limite });
  if (error) throw sinBase();
  return data.map((r) => ({ ...contacto(r), ultimo: r.ultimo }));
}

/** Clientes cuyo @usuario empieza con `prefijo`, sin la propia cuenta. */
export async function sugerirUsuarios(prefijo: string, excluirId: string, limite = 5): Promise<Contacto[]> {
  const { data, error } = await supabaseAdmin().rpc("sugerir_usuarios", { p_prefijo: prefijo, p_excluir: excluirId, p_limite: limite });
  if (error) throw sinBase();
  return data.map(contacto);
}

/** Un envío por id, sin filtrar por remitente: el permiso lo decide rolEn(). */
export async function envioPorId(id: string): Promise<Envio | null> {
  const { data, error } = await supabaseAdmin().from("transfers").select("*").eq("id", id).maybeSingle();
  if (error) throw sinBase();
  return data;
}

/** Lo que `remitenteId` envió (confirmado o en camino) desde `desde`. Usa el índice transfers_sender. */
export async function enviadoDesde(remitenteId: string, desde: Date): Promise<bigint> {
  const { data, error } = await supabaseAdmin()
    .from("transfers")
    .select("amount_stroops")
    .eq("sender_id", remitenteId)
    .in("status", ["pending", "confirmed"])
    .gte("created_at", desde.toISOString());
  if (error) throw sinBase();
  return data.reduce((t, f) => t + BigInt(f.amount_stroops), 0n);
}
