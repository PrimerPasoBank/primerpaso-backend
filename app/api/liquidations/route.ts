// Mora y liquidación (solo admin).
//  GET  → préstamos activos con su cotización en vivo (mora, liquidable, recargo).
//  POST → { loanId } liquida on-chain firmando como admin: la treasury cobra
//         capital + interés + recargo y el remanente vuelve al depositante.
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { exigirUsuario, manejar, ErrorApi, auditar, notificar, linkTx } from "@/lib/comun/api";
import { LOAN_ID, aUsdc, arg, cotizarPago, ejecutarComoServidor, operatorKeypair } from "@/lib/cadena/soroban";
import { sincronizarEnSegundoPlano } from "@/lib/cadena/indexer";
import { leerJson } from "@/lib/comun/cuerpo";
import { mapearConTope } from "@/lib/comun/paralelo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

/** Cada préstamo activo se cotiza en la red: tope de lista y de consultas a la vez. */
const MAXIMO_LISTA = 200;
const A_LA_VEZ = 8;

export const GET = manejar(async () => {
  await exigirUsuario(["admin"]);
  const { data, error } = await supabaseAdmin()
    .from("loans")
    .select("id, onchain_loan_id, student_id, borrower_address, depositor_address, principal, outstanding, collateral_locked, status, student:profiles!loans_student_id_fkey(full_name)")
    .eq("loan_contract_id", LOAN_ID)
    .eq("status", "active")
    .order("onchain_loan_id")
    .limit(MAXIMO_LISTA);
  if (error) throw new ErrorApi(error.message, 500);

  const prestamos = await mapearConTope(data ?? [], A_LA_VEZ, async (l) => {
    const q = await cotizarPago(l.onchain_loan_id);
    return {
      ...l,
      enMora: q?.overdue ?? false,
      liquidable: q?.liquidatable ?? false,
      vence: q ? new Date(Number(q.next_due_ts) * 1000).toISOString() : null,
      vencido: q ? aUsdc(q.overdue_amount) : 0,
      recargo: q ? aUsdc(q.late_fee) : 0,
    };
  });
  return Response.json({ prestamos });
});

export const POST = manejar(async (req: Request) => {
  const user = await exigirUsuario(["admin"]);
  const parsed = z.object({ loanId: z.coerce.number().int().positive() }).safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  const { loanId } = parsed.data;

  const q = await cotizarPago(loanId);
  if (!q) throw new ErrorApi("Este crédito ya no está activo: no tiene cuotas por pagar");
  if (!q.liquidatable) throw new ErrorApi("El préstamo aún no está en mora o la gracia no terminó");

  // Firma la llave del operador (el contrato acepta admin u operator): la
  // llave admin del contrato no vive en el servidor de producción.
  const operador = operatorKeypair();
  const r = await ejecutarComoServidor(operador, LOAN_ID, "liquidate", [arg.address(operador.publicKey()), arg.u64(loanId)]);
  if (!r.ok) throw new ErrorApi(`La liquidación falló (${r.detail ?? "sin detalle"})`, 502);

  await auditar(user.id, "loan_liquidated", "loan", String(loanId), { tx_hash: r.hash });
  sincronizarEnSegundoPlano();

  const { data: loan } = await supabaseAdmin()
    .from("loans")
    .select("student_id")
    .eq("loan_contract_id", LOAN_ID)
    .eq("onchain_loan_id", loanId)
    .maybeSingle();
  if (loan?.student_id) await notificar(loan.student_id, "loan_liquidated", { loan_id: loanId, tx_hash: r.hash });

  return Response.json({ ok: true, hash: r.hash, link: linkTx(r.hash) });
});
