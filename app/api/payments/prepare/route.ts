// Prepara el pago de una cuota en USDC (on-chain) para firmar con la wallet o la passkey.
// Sin montos, paga la próxima cuota completa: interés pendiente + capital.
// Puede pagar el estudiante o su garante.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { exigirCliente, manejar, ErrorApi } from "@/lib/comun/api";
import { pagoSchema } from "@/lib/seguridad/validation";
import { puedeVerPrestamo } from "@/lib/modulos/credito/aplicacion/prestamos";
import { LOAN_ID, aStroops, aUsdc, arg, cotizarPago } from "@/lib/cadena/soroban";
import { balanceUsdc } from "@/lib/cadena/stellar";
import { dinero } from "@/lib/comun/format";
import { prepararOperacion } from "@/lib/modulos/cuenta/aplicacion/operacion";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();
  if (!user.wallet) throw new ErrorApi("Primero crea tu cuenta en Perfil");
  const parsed = pagoSchema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  const { loanId, principalUsd, interestUsd } = parsed.data;

  const { data: loan } = await supabaseAdmin()
    .from("loans")
    .select("student_id, depositor_address, borrower_address, application_id, status")
    .eq("loan_contract_id", LOAN_ID)
    .eq("onchain_loan_id", loanId)
    .maybeSingle();
  if (!loan) throw new ErrorApi("No encontramos ese crédito", 404);
  if (!(await puedeVerPrestamo(loan, user))) throw new ErrorApi("Este crédito no es tuyo", 403);
  if (loan.status !== "active") throw new ErrorApi("Este crédito ya no está activo: no tiene cuotas por pagar");

  const q = await cotizarPago(loanId);
  if (!q) throw new ErrorApi("No pudimos calcular tu cuota. Intenta de nuevo en un momento", 502);
  const capital = principalUsd !== undefined ? aStroops(principalUsd) : q.next_installment_principal;
  const interes = interestUsd !== undefined ? aStroops(interestUsd) : q.interest_due;
  if (capital + interes <= BigInt(0)) throw new ErrorApi("No hay nada que pagar");

  const saldo = await balanceUsdc(user.wallet);
  if (saldo < capital + interes) {
    throw new ErrorApi(`Tu saldo no alcanza para la cuota de ${dinero(capital + interes)}: te faltan ${dinero(capital + interes - saldo)}`);
  }

  const op = await prepararOperacion(
    user.wallet,
    LOAN_ID,
    [arg.address(user.wallet), arg.u64(loanId), arg.i128(capital), arg.i128(interes)],
    { perfilId: user.id, entityId: String(loanId), method: "repay" },
  );
  return Response.json({ ...op, capital: aUsdc(capital), interes: aUsdc(interes), total: aUsdc(capital + interes) });
});
