// Acceso a la base para la familia. Crear, aceptar y salir pasan por
// funciones de la base: ellas cuidan que nadie esté en dos familias, que no
// entre un sexto miembro y que la familia siempre tenga dueño.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ErrorApi } from "@/lib/comun/api";
import type { Miembro } from "@/lib/modulos/familia/dominio/familia";
import type { Cobro } from "@/lib/modulos/cobros/dominio/cobro";

const sinBase = () => new ErrorApi("No pudimos consultar tu familia. Intenta de nuevo en un momento", 503);

export type Familia = { id: string; nombre: string; creada: string };
export type PerfilCorto = { id: string; nombre: string; handle: string | null };

type FilaPerfil = { id: string; full_name: string | null; handle: string | null };
const corto = (p: FilaPerfil): PerfilCorto => ({ id: p.id, nombre: p.full_name?.trim() || `@${p.handle ?? "alguien"}`, handle: p.handle });

/** Pedido con quién lo hizo y a quién: vienen en la misma consulta (join), sin un viaje más. */
export type PedidoConPerfiles = Cobro & { de?: PerfilCorto | null; para?: PerfilCorto | null };

const CAMPOS_PEDIDO =
  "*, de:profiles!payment_requests_collector_id_fkey(id, full_name, handle), para:profiles!payment_requests_payer_id_fkey(id, full_name, handle)";

type FilaPedido = Cobro & { de: FilaPerfil | null; para: FilaPerfil | null };
const conPerfiles = (filas: FilaPedido[]): PedidoConPerfiles[] =>
  filas.map((f) => ({ ...f, de: f.de ? corto(f.de) : null, para: f.para ? corto(f.para) : null }));

/** La familia en la que la persona está activa, o null. */
export async function familiaDe(perfilId: string): Promise<Familia | null> {
  const db = supabaseAdmin();
  const m = await db.from("family_members").select("family_id").eq("profile_id", perfilId).eq("status", "active").maybeSingle();
  if (m.error) throw sinBase();
  if (!m.data) return null;
  const f = await db.from("families").select("id, name, created_at").eq("id", m.data.family_id).maybeSingle();
  if (f.error) throw sinBase();
  return f.data ? { id: f.data.id, nombre: f.data.name, creada: f.data.created_at } : null;
}

export async function miembrosDe(familiaId: string): Promise<Miembro[]> {
  const { data, error } = await supabaseAdmin()
    .from("family_members")
    .select("profile_id, role, status, joined_at, created_at, monthly_limit_stroops")
    .eq("family_id", familiaId)
    .order("created_at");
  if (error) throw sinBase();
  return data;
}

/** Invitaciones pendientes que recibió la persona, con la familia y quién invitó. */
export async function invitacionesDe(perfilId: string): Promise<{ familia: Familia; invitadoPor: string | null; creada: string }[]> {
  const db = supabaseAdmin();
  const m = await db
    .from("family_members")
    .select("family_id, invited_by, created_at")
    .eq("profile_id", perfilId)
    .eq("status", "invited")
    .order("created_at", { ascending: false });
  if (m.error) throw sinBase();
  if (!m.data.length) return [];
  const f = await db.from("families").select("id, name, created_at").in("id", m.data.map((x) => x.family_id));
  if (f.error) throw sinBase();
  const porId = new Map(f.data.map((x) => [x.id, x]));
  return m.data.flatMap((x) => {
    const fam = porId.get(x.family_id);
    return fam ? [{ familia: { id: fam.id, nombre: fam.name, creada: fam.created_at }, invitadoPor: x.invited_by, creada: x.created_at }] : [];
  });
}

export async function perfiles(ids: string[]): Promise<Map<string, PerfilCorto>> {
  const r = new Map<string, PerfilCorto>();
  if (!ids.length) return r;
  const { data, error } = await supabaseAdmin().from("profiles").select("id, full_name, handle").in("id", [...new Set(ids)]);
  if (error) throw sinBase();
  for (const p of data) r.set(p.id, corto(p));
  return r;
}

/** Crea la familia con su dueño. null si la persona ya está en otra. */
export async function crear(perfilId: string, nombre: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin().rpc("crear_familia", { p_perfil: perfilId, p_nombre: nombre });
  if (!error) return data;
  if (error.message.includes("ya_en_otra") || error.code === "23505") return null;
  throw sinBase();
}

/** false si la persona ya estaba invitada (otro pedido ganó). */
export async function invitar(familiaId: string, perfilId: string, por: string): Promise<boolean> {
  const { error } = await supabaseAdmin().from("family_members").insert({ family_id: familiaId, profile_id: perfilId, invited_by: por });
  if (!error) return true;
  if (error.code === "23505") return false;
  throw sinBase();
}

/** 'ok', 'sin_invitacion', 'ya_en_otra' o 'llena'. */
export async function aceptar(familiaId: string, perfilId: string, maximo: number): Promise<string> {
  const { data, error } = await supabaseAdmin().rpc("aceptar_familia", { p_familia: familiaId, p_perfil: perfilId, p_maximo: maximo });
  if (error) throw sinBase();
  return data;
}

/** Borra una invitación pendiente. false si no había. */
export async function borrarInvitacion(familiaId: string, perfilId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("family_members")
    .delete()
    .eq("family_id", familiaId)
    .eq("profile_id", perfilId)
    .eq("status", "invited")
    .select("profile_id");
  if (error) throw sinBase();
  return data.length > 0;
}

/** Quita a un miembro activo que no es el dueño. false si ya no estaba. */
export async function quitarMiembro(familiaId: string, perfilId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("family_members")
    .delete()
    .eq("family_id", familiaId)
    .eq("profile_id", perfilId)
    .eq("role", "member")
    .select("profile_id");
  if (error) throw sinBase();
  return data.length > 0;
}

/** Totales del mes de una familia (resumen_familia). */
export async function resumenDelMes(
  familiaId: string,
  desde: string,
  hasta: string,
): Promise<{ envios: number; movido: number; pedidos: number; pagados: number; rechazados: number }> {
  const { data, error } = await supabaseAdmin().rpc("resumen_familia", { p_familia: familiaId, p_desde: desde, p_hasta: hasta });
  if (error || !data?.[0]) throw sinBase();
  return data[0];
}

/** Lo que la persona pidió desde `desde` (pedidos abiertos y pagados). */
export async function pedidoDelMes(perfilId: string, desde: string): Promise<number> {
  const { data, error } = await supabaseAdmin().rpc("pedido_del_mes", { p_perfil: perfilId, p_desde: desde });
  if (error) throw sinBase();
  return Number(data ?? 0);
}

/** Pone o quita (null) el límite mensual de un miembro activo que no es el dueño. false si ya no estaba. */
export async function ponerLimite(familiaId: string, perfilId: string, stroops: number | null): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("family_members")
    .update({ monthly_limit_stroops: stroops })
    .eq("family_id", familiaId)
    .eq("profile_id", perfilId)
    .eq("status", "active")
    .eq("role", "member")
    .select("profile_id");
  if (error) throw sinBase();
  return data.length > 0;
}

/** 'ok', 'no_es_dueno' o 'no_es_miembro'. */
export async function pasar(familiaId: string, duenoId: string, nuevoId: string): Promise<string> {
  const { data, error } = await supabaseAdmin().rpc("pasar_administracion", { p_familia: familiaId, p_dueno: duenoId, p_nuevo: nuevoId });
  if (error) throw sinBase();
  return data;
}

/** 'ok', 'no_es_miembro' o 'debe_pasar' (el dueño tiene más miembros). */
export async function salir(familiaId: string, perfilId: string): Promise<string> {
  const { data, error } = await supabaseAdmin().rpc("salir_de_familia", { p_familia: familiaId, p_perfil: perfilId });
  if (error) throw sinBase();
  return data;
}

/** Pedidos de dinero que recibió la persona, del más nuevo al más viejo. */
export async function pedidosPara(pagadorId: string, limite = 30): Promise<PedidoConPerfiles[]> {
  const { data, error } = await supabaseAdmin()
    .from("payment_requests")
    .select(CAMPOS_PEDIDO)
    .eq("payer_id", pagadorId)
    .order("created_at", { ascending: false })
    .limit(limite);
  if (error) throw sinBase();
  return conPerfiles(data as unknown as FilaPedido[]);
}

/** Pedidos de dinero que hizo la persona (cobros con destinatario). */
export async function pedidosDe(cobradorId: string, limite = 30): Promise<PedidoConPerfiles[]> {
  const { data, error } = await supabaseAdmin()
    .from("payment_requests")
    .select(CAMPOS_PEDIDO)
    .eq("collector_id", cobradorId)
    .not("payer_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(limite);
  if (error) throw sinBase();
  return conPerfiles(data as unknown as FilaPedido[]);
}

/** Pedidos abiertos y sin vencer que hizo la persona. */
export async function pedidosAbiertos(cobradorId: string, ahora: Date): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from("payment_requests")
    .select("id", { count: "exact", head: true })
    .eq("collector_id", cobradorId)
    .not("payer_id", "is", null)
    .eq("status", "open")
    .gt("expires_at", ahora.toISOString());
  if (error) throw sinBase();
  return count ?? 0;
}

/** Rechaza un pedido abierto dirigido a esa persona, con su motivo. false si ya no estaba abierto. */
export async function rechazar(id: string, pagadorId: string, motivo: string | null): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("payment_requests")
    .update({ status: "declined", decline_reason: motivo })
    .eq("id", id)
    .eq("payer_id", pagadorId)
    .eq("status", "open")
    .select("id");
  if (error) throw sinBase();
  return data.length > 0;
}
