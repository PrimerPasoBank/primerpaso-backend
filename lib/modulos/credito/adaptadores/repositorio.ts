// Acceso a la base para el crédito del cliente: cuotas por pagar e identidad
// de quien respalda. Solo lectura.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ErrorApi } from "@/lib/comun/api";
import { LOAN_ID } from "@/lib/cadena/soroban";
import type { CuotaPendiente } from "@/lib/modulos/credito/dominio/cuota";

const sinBase = () => new ErrorApi("No pudimos consultar tu crédito. Intenta de nuevo en un momento", 503);

/**
 * Cuotas sin pagar de los préstamos activos de la persona, en un solo viaje:
 * el préstamo va unido a la cuota (inner join) y se filtra por él.
 */
export async function cuotasSinPagar(perfilId: string): Promise<CuotaPendiente[]> {
  const { data, error } = await supabaseAdmin()
    .from("installments")
    .select("loan_id, number, due_at, principal_due, interest_due, paid_at, prestamo:loans!inner(installments)")
    .eq("prestamo.student_id", perfilId)
    .eq("prestamo.status", "active")
    .is("paid_at", null)
    .order("due_at")
    .limit(24);
  if (error) throw sinBase();
  return data.map(({ prestamo, ...c }) => ({
    ...c,
    principal_due: Number(c.principal_due),
    interest_due: Number(c.interest_due),
    total: prestamo?.installments ?? 0,
  }));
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

/** Un préstamo del contrato vigente por su número en la cadena, con lo que hace falta para saber quién lo ve. */
export async function prestamoPorId(onchainId: number) {
  const { data, error } = await supabaseAdmin()
    .from("loans")
    .select("student_id, depositor_address, borrower_address, application_id, status")
    .eq("loan_contract_id", LOAN_ID)
    .eq("onchain_loan_id", onchainId)
    .maybeSingle();
  if (error) throw sinBase();
  return data;
}

export type CuotaPorRecordar = {
  id: string;
  number: number;
  due_at: string;
  principal_due: number;
  interest_due: number;
  student_id: string;
  total: number;
  onchain_loan_id: number;
};

/** Cuotas sin pagar ni recordar de préstamos activos que vencen entre `desde` y `hasta`. */
export async function cuotasPorRecordar(desde: Date, hasta: Date): Promise<CuotaPorRecordar[]> {
  const { data, error } = await supabaseAdmin()
    .from("installments")
    .select("id, number, due_at, principal_due, interest_due, prestamo:loans!inner(student_id, installments, onchain_loan_id, status, loan_contract_id)")
    .is("paid_at", null)
    .is("reminded_at", null)
    .gt("due_at", desde.toISOString())
    .lte("due_at", hasta.toISOString())
    .eq("prestamo.status", "active")
    .eq("prestamo.loan_contract_id", LOAN_ID)
    .order("due_at")
    .limit(500);
  if (error) throw sinBase();
  return data.flatMap(({ prestamo, ...c }) =>
    prestamo?.student_id
      ? [{ ...c, principal_due: Number(c.principal_due), interest_due: Number(c.interest_due), student_id: prestamo.student_id, total: prestamo.installments, onchain_loan_id: prestamo.onchain_loan_id }]
      : [],
  );
}

/** Marca las cuotas como recordadas y devuelve solo las que no lo estaban: así nadie recibe dos avisos. */
export async function marcarRecordadas(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabaseAdmin()
    .from("installments")
    .update({ reminded_at: new Date().toISOString() })
    .in("id", ids)
    .is("reminded_at", null)
    .select("id");
  if (error) throw sinBase();
  return data.map((r) => r.id);
}
