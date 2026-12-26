// Acceso a la base para el crédito del cliente: cuotas por pagar e identidad
// de quien respalda. Solo lectura.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ErrorApi } from "@/lib/comun/api";
import type { CuotaPendiente } from "@/lib/modulos/credito/dominio/cuota";

const sinBase = () => new ErrorApi("No pudimos consultar tu crédito. Intenta de nuevo en un momento", 503);

/** Cuotas sin pagar de los préstamos activos de la persona. */
export async function cuotasSinPagar(perfilId: string): Promise<CuotaPendiente[]> {
  const db = supabaseAdmin();
  const prestamos = await db.from("loans").select("id, installments").eq("student_id", perfilId).eq("status", "active");
  if (prestamos.error) throw sinBase();
  if (!prestamos.data.length) return [];
  const total = new Map(prestamos.data.map((p) => [p.id, p.installments]));
  const { data, error } = await db
    .from("installments")
    .select("loan_id, number, due_at, principal_due, interest_due, paid_at")
    .in("loan_id", [...total.keys()])
    .is("paid_at", null)
    .order("due_at")
    .limit(24);
  if (error) throw sinBase();
  return data.map((c) => ({ ...c, principal_due: Number(c.principal_due), interest_due: Number(c.interest_due), total: total.get(c.loan_id) ?? 0 }));
}

/** Estado de la última verificación de identidad de la persona, o null. */
export async function identidadDe(perfilId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from("kyc_submissions")
    .select("status")
    .eq("profile_id", perfilId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw sinBase();
  return data?.status ?? null;
}

/** El garante de la última invitación aceptada por la persona, o null. */
export async function garantePorInvitacion(perfilId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from("guarantor_invitations")
    .select("guarantor_id")
    .eq("student_id", perfilId)
    .eq("status", "accepted")
    .not("guarantor_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw sinBase();
  return data?.guarantor_id ?? null;
}

/** Estado de la última verificación de identidad de cada persona. */
export async function identidades(perfilIds: string[]): Promise<Map<string, string>> {
  const r = new Map<string, string>();
  if (!perfilIds.length) return r;
  const { data, error } = await supabaseAdmin()
    .from("kyc_submissions")
    .select("profile_id, status, created_at")
    .in("profile_id", perfilIds)
    .order("created_at", { ascending: false });
  if (error) throw sinBase();
  // Vienen de la más nueva a la más vieja: la primera de cada persona es la que vale.
  for (const k of data) if (!r.has(k.profile_id)) r.set(k.profile_id, k.status);
  return r;
}
