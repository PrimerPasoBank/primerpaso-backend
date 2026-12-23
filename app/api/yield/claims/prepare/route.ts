// Prepara el rescate de una garantía pendiente para que la firme su depositante.
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { arg, leerReclamoRendimiento, LOAN_ID, prepararParaWallet } from "@/lib/cadena/soroban";
import { registrarPreparada } from "@/lib/cadena/transacciones";

const schema = z.object({ claimId: z.string().regex(/^[1-9]\d{0,14}$/) });

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();
  if (!user.wallet) throw new ErrorApi("Primero vincula tu wallet");
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) throw new ErrorApi("El identificador del reclamo no es válido");
  const claimId = Number(parsed.data.claimId);

  const { data: claim, error } = await supabaseAdmin().from("yield_claims")
    .select("onchain_claim_id, loan_id, depositor_address, status")
    .eq("loan_contract_id", LOAN_ID).eq("onchain_claim_id", claimId).maybeSingle();
  if (error) throw new ErrorApi("No se pudo consultar el reclamo", 503);
  if (!claim) throw new ErrorApi("Reclamo no encontrado", 404);
  if (claim.depositor_address !== user.wallet) throw new ErrorApi("Solo quien depositó la garantía puede rescatarla", 403);
  if (claim.status !== "pending") throw new ErrorApi("Este reclamo ya fue rescatado", 409);

  const onchain = await leerReclamoRendimiento(claimId);
  if (!onchain || onchain.depositor !== user.wallet || Number(onchain.id) !== claimId) {
    throw new ErrorApi("El reclamo ya no está disponible en el contrato", 409);
  }
  const xdr = await prepararParaWallet(user.wallet, LOAN_ID, "claim_collateral", [
    arg.address(user.wallet),
    arg.u64(claimId),
  ]);
  await registrarPreparada(xdr, user.id, String(claimId), "claim_collateral");
  return Response.json({ xdr, claimId });
});
