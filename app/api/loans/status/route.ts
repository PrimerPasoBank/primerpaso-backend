// Estado de préstamos.
//  GET ?loanId=<id on-chain> → detalle: caché + estado y cotización en vivo
//                               desde la cadena, cuotas, pagos y garantía.
//  GET (sin parámetros)      → los 50 préstamos más recientes del usuario
//                               (staff: de todos). Cada activo trae su
//                               cotización de la red: el tope evita cientos
//                               de consultas a la cadena en un solo pedido.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { exigirUsuario, manejar, ErrorApi } from "@/lib/comun/api";
import { puedeVerPrestamo } from "@/lib/modulos/credito/aplicacion/prestamos";
import { LOAN_ID, aUsdc, cotizarPago, leerPrestamo } from "@/lib/cadena/soroban";
import { mapearConTope } from "@/lib/comun/paralelo";

const MAXIMO_LISTA = 50;

/** Cotización en USDC (número) para el cliente. */
async function cotizacion(onchainId: number) {
  const q = await cotizarPago(onchainId);
  if (!q) return null;
  return {
    interes: aUsdc(q.interest_due),
    capitalProximaCuota: aUsdc(q.next_installment_principal),
    totalProximaCuota: aUsdc(q.interest_due + q.next_installment_principal),
    saldoCapital: aUsdc(q.principal_outstanding),
    vence: new Date(Number(q.next_due_ts) * 1000).toISOString(),
    vencido: aUsdc(q.overdue_amount),
    enMora: q.overdue,
    liquidable: q.liquidatable,
    recargo: aUsdc(q.late_fee),
  };
}

export const GET = manejar(async (req: Request) => {
  const user = await exigirUsuario();
  const db = supabaseAdmin();
  const loanId = new URL(req.url).searchParams.get("loanId");

  if (!loanId) {
    let q = db.from("loans").select("*").eq("loan_contract_id", LOAN_ID).order("onchain_loan_id", { ascending: false }).limit(MAXIMO_LISTA);
    if (!user.esStaff) {
      const filtros = [`student_id.eq.${user.id}`];
      if (user.wallet) filtros.push(`depositor_address.eq.${user.wallet}`);
      // También los préstamos que respalda.
      const { data: apps } = await db.from("loan_applications").select("id").eq("guarantor_id", user.id).order("created_at", { ascending: false }).limit(MAXIMO_LISTA);
      if (apps?.length) filtros.push(`application_id.in.(${apps.map((a) => a.id).join(",")})`);
      q = q.or(filtros.join(","));
    }
    const { data, error } = await q;
    if (error) throw new ErrorApi(error.message, 500);
    const prestamos = await mapearConTope(data ?? [], 8, async (l) => ({
      ...l,
      cotizacion: l.status === "active" ? await cotizacion(l.onchain_loan_id) : null,
    }));
    return Response.json({ prestamos });
  }

  const { data: loan } = await db
    .from("loans")
    .select("*")
    .eq("loan_contract_id", LOAN_ID)
    .eq("onchain_loan_id", Number(loanId))
    .maybeSingle();
  if (!loan) throw new ErrorApi("No encontramos ese crédito", 404);
  if (!(await puedeVerPrestamo(loan, user))) throw new ErrorApi("Este crédito no es tuyo", 403);

  const [onchain, cot, cuotas, pagos, garantia, reclamos] = await Promise.all([
    leerPrestamo(loan.onchain_loan_id),
    loan.status === "active" ? cotizacion(loan.onchain_loan_id) : null,
    db.from("installments").select("*").eq("loan_id", loan.id).order("number"),
    db.from("payments").select("*").eq("loan_id", loan.id).order("created_at"),
    db.from("collateral_events").select("*").eq("loan_id", loan.id).order("created_at"),
    db.from("yield_claims").select("onchain_claim_id, basis_usd, status, depositor_address, created_at, settled_at, depositor_share_usd")
      .eq("loan_id", loan.id).order("created_at", { ascending: false }),
  ]);

  return Response.json({
    prestamo: loan,
    cadena: onchain && {
      estado: onchain.status,
      capitalPagado: aUsdc(onchain.principal_paid),
      interesPagado: aUsdc(onchain.interest_paid),
      garantiaLiberada: aUsdc(onchain.collateral_released),
      garantiaInicial: aUsdc(onchain.collateral_initial),
      cuotasPagadas: onchain.installments_paid,
    },
    // Desde cuándo se puede cobrar de la garantía: vencimiento + la gracia de este préstamo.
    cotizacion: cot && {
      ...cot,
      cobroDesde: onchain ? new Date(Date.parse(cot.vence) + Number(onchain.terms.grace_seconds) * 1000).toISOString() : null,
    },
    cuotas: cuotas.data ?? [],
    pagos: pagos.data ?? [],
    garantia: garantia.data ?? [],
    reclamos: reclamos.data ?? [],
  });
});
