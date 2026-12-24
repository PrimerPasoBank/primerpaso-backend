// Envía el rescate firmado por el depositante y sincroniza su evento on-chain.
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { auditar, ErrorApi, exigirCliente, linkTx, manejar } from "@/lib/comun/api";
import { LOAN_ID, validarXdr } from "@/lib/cadena/soroban";
import { remitente } from "@/lib/cadena/remitente";
import { sincronizarEnSegundoPlano } from "@/lib/cadena/indexer";
import { confirmarPreparada, exigirPreparada } from "@/lib/cadena/transacciones";

const schema = z.object({
  claimId: z.string().regex(/^[1-9]\d{0,14}$/),
  signedXdr: z.string().min(1),
});

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();
  if (!user.wallet) throw new ErrorApi("Primero vincula tu wallet");
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) throw new ErrorApi("Falta la transacción firmada o el identificador del reclamo");
  const { claimId, signedXdr } = parsed.data;
  const tx = validarXdr(signedXdr, LOAN_ID, "claim_collateral", user.wallet);
  const hash = Buffer.from(tx.hash()).toString("hex");
  const preparada = await exigirPreparada(hash, user.id, claimId, "claim_collateral");
  if (preparada.confirmed_at) return Response.json({ ok: true, hash, link: linkTx(hash) });

  const { data: claim, error } = await supabaseAdmin().from("yield_claims")
    .select("depositor_address, status")
    .eq("loan_contract_id", LOAN_ID).eq("onchain_claim_id", Number(claimId)).maybeSingle();
  if (error) throw new ErrorApi("No se pudo verificar el reclamo", 503);
  if (!claim || claim.status !== "pending") throw new ErrorApi("Este reclamo ya no está pendiente", 409);
  if (claim.depositor_address !== user.wallet) throw new ErrorApi("Solo quien depositó la garantía puede rescatarla", 403);

  const result = await remitente().enviar(tx);
  if (!result.ok) throw new ErrorApi(`El rescate falló (${result.detail ?? "sin detalle"})`, 502);
  await confirmarPreparada(hash, {});
  await auditar(user.id, "yield_claim_submitted", "yield_claim", claimId, { tx_hash: result.hash });
  sincronizarEnSegundoPlano();
  return Response.json({ ok: true, hash: result.hash, link: linkTx(result.hash) });
});
