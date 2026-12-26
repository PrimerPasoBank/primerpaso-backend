// Prepara el rescate de una garantía pendiente para que la firme su depositante.
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ErrorApi, exigirClienteActivo, manejar } from "@/lib/comun/api";
import { arg, leerReclamoRendimiento, LOAN_ID } from "@/lib/cadena/soroban";
import { prepararOperacion } from "@/lib/modulos/cuenta/aplicacion/operacion";
import { leerJson } from "@/lib/comun/cuerpo";

const schema = z.object({ claimId: z.string().regex(/^[1-9]\d{0,14}$/) });

export const POST = manejar(async (req: Request) => {
  const user = await exigirClienteActivo();
  if (!user.wallet) throw new ErrorApi("Primero crea tu cuenta en Perfil");
  const parsed = schema.safeParse(await leerJson(req));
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
    throw new ErrorApi("Este rescate ya se cobró o no está disponible", 409);
  }
  const op = await prepararOperacion(user.wallet, LOAN_ID, [arg.address(user.wallet), arg.u64(claimId)], {
    perfilId: user.id,
    entityId: String(claimId),
    method: "claim_collateral",
  });
  return Response.json({ ...op, claimId });
});
