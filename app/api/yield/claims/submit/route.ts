// Envía el rescate firmado por el depositante y sincroniza su evento on-chain.
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { auditar, ErrorApi, exigirClienteActivo, linkTx, manejar } from "@/lib/comun/api";
import { LOAN_ID } from "@/lib/cadena/soroban";
import { firmaDe, operacionFirmada } from "@/lib/modulos/cuenta/aplicacion/operacion";
import { sincronizarEnSegundoPlano } from "@/lib/cadena/indexer";
import { confirmarPreparada } from "@/lib/cadena/transacciones";
import { leerJson } from "@/lib/comun/cuerpo";

const schema = z.object({ claimId: z.string().regex(/^[1-9]\d{0,14}$/) });

export const POST = manejar(async (req: Request) => {
  const user = await exigirClienteActivo();
  if (!user.wallet) throw new ErrorApi("Primero crea tu cuenta en Perfil");
  const body = await leerJson(req);
  const parsed = schema.safeParse(body);
  const firmada = firmaDe(body);
  if (!parsed.success || !firmada) throw new ErrorApi("Falta la confirmación o el identificador del reclamo");
  const { claimId } = parsed.data;
  const op = await operacionFirmada(user.wallet, firmada, LOAN_ID, { perfilId: user.id, entityId: claimId, method: "claim_collateral" });
  if (op.preparada.confirmed_at) {
    const hash = (op.preparada.result as { hash?: string } | null)?.hash ?? op.clave;
    return Response.json({ ok: true, hash, link: linkTx(hash) });
  }

  const { data: claim, error } = await supabaseAdmin().from("yield_claims")
    .select("depositor_address, status")
    .eq("loan_contract_id", LOAN_ID).eq("onchain_claim_id", Number(claimId)).maybeSingle();
  if (error) throw new ErrorApi("No se pudo verificar el reclamo", 503);
  if (!claim || claim.status !== "pending") throw new ErrorApi("Este reclamo ya no está pendiente", 409);
  if (claim.depositor_address !== user.wallet) throw new ErrorApi("Solo quien depositó la garantía puede rescatarla", 403);

  const result = await op.enviar();
  if (!result.ok) {
    console.error("[yield/claims/submit] La red rechazó el rescate", result.detail);
    throw new ErrorApi("La red no aceptó el rescate y no se movió dinero. Intenta de nuevo en un momento", 502);
  }
  await confirmarPreparada(op.clave, { hash: result.hash ?? null });
  await auditar(user.id, "yield_claim_submitted", "yield_claim", claimId, { tx_hash: result.hash });
  sincronizarEnSegundoPlano();
  return Response.json({ ok: true, hash: result.hash, link: linkTx(result.hash) });
});
