// Acceso a la base para atención a clientes. Solo lo usa el equipo, desde el
// servidor (service_role).
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseLectura } from "@/lib/supabase/lectura";
import { ErrorApi } from "@/lib/comun/api";
import type { Database } from "@/lib/database.types";
import type { Busqueda } from "@/lib/modulos/admin/dominio/busqueda";

export type FilaCliente = Database["public"]["Functions"]["buscar_clientes"]["Returns"][number];

const sinBase = () => new ErrorApi("No pudimos consultar los clientes. Intenta de nuevo en un momento", 503);

export async function buscar(b: Busqueda, limite = 20): Promise<FilaCliente[]> {
  const { data, error } = await supabaseLectura().rpc("buscar_clientes", { p_por: b.por, p_valor: b.valor, p_limite: limite });
  if (error) throw sinBase();
  return data ?? [];
}

export async function porId(id: string): Promise<FilaCliente | null> {
  return (await buscar({ por: "id", valor: id }, 1))[0] ?? null;
}

export type Actividad = {
  congelamiento: { desde: string; motivo: string; por: string | null } | null;
  kyc: string | null;
  cuentaConPasskey: boolean;
  envios: { id: string; sale: boolean; stroops: number; estado: string; nota: string | null; fecha: string }[];
  cobros: { codigo: string; concepto: string; stroops: number | null; estado: string; fecha: string }[];
  prestamos: { activos: number; total: number };
};

/** Lo que el equipo necesita ver de un cliente para atenderlo. Sin claves ni datos de la passkey. */
export async function actividad(id: string): Promise<Actividad> {
  const db = supabaseAdmin();
  const [perfil, kyc, wallet, envios, cobros, prestamos] = await Promise.all([
    db.from("profiles").select("frozen_at, frozen_reason, frozen_by").eq("id", id).maybeSingle(),
    db.from("kyc_submissions").select("status").eq("profile_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("wallets").select("kind").eq("profile_id", id).eq("is_primary", true).limit(1).maybeSingle(),
    db
      .from("transfers")
      .select("id, sender_id, amount_stroops, status, note, created_at")
      .or(`sender_id.eq.${id},recipient_id.eq.${id}`)
      .order("created_at", { ascending: false })
      .limit(10),
    db.from("payment_requests").select("code, concept, amount_stroops, status, created_at").eq("collector_id", id).order("created_at", { ascending: false }).limit(5),
    db.from("loans").select("status").eq("student_id", id),
  ]);
  for (const r of [perfil, kyc, wallet, envios, cobros, prestamos]) if (r.error) throw sinBase();

  const p = perfil.data;
  let por: string | null = null;
  if (p?.frozen_by) {
    const quien = await db.from("profiles").select("full_name").eq("id", p.frozen_by).maybeSingle();
    por = quien.data?.full_name ?? null;
  }
  return {
    congelamiento: p?.frozen_at ? { desde: p.frozen_at, motivo: p.frozen_reason ?? "", por } : null,
    kyc: kyc.data?.status ?? null,
    cuentaConPasskey: wallet.data?.kind === "contrato",
    envios: (envios.data ?? []).map((e) => ({
      id: e.id,
      sale: e.sender_id === id,
      stroops: e.amount_stroops,
      estado: e.status,
      nota: e.note,
      fecha: e.created_at,
    })),
    cobros: (cobros.data ?? []).map((c) => ({ codigo: c.code, concepto: c.concept, stroops: c.amount_stroops, estado: c.status, fecha: c.created_at })),
    prestamos: { activos: (prestamos.data ?? []).filter((l) => l.status === "active").length, total: prestamos.data?.length ?? 0 },
  };
}

/** Congela o descongela. false si ya estaba así (nadie pisa al otro). */
export async function cambiarCongelada(id: string, congelar: { motivo: string; por: string } | null): Promise<boolean> {
  const db = supabaseAdmin();
  const q = congelar
    ? db.from("profiles").update({ frozen_at: new Date().toISOString(), frozen_reason: congelar.motivo, frozen_by: congelar.por }).eq("id", id).is("frozen_at", null)
    : db.from("profiles").update({ frozen_at: null, frozen_reason: null, frozen_by: null }).eq("id", id).not("frozen_at", "is", null);
  const { data, error } = await q.select("id");
  if (error) throw sinBase();
  return data.length > 0;
}
