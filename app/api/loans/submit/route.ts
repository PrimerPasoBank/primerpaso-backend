// Envía a la red un paso del préstamo ya firmado (transacción de la wallet o
// firma de la passkey). La caché la actualiza el indexador en segundo plano.
import { exigirClienteActivo, manejar, ErrorApi, auditar, linkTx } from "@/lib/comun/api";
import { pasoPrestamoSchema } from "@/lib/seguridad/validation";
import { solicitudParaActuar } from "@/lib/modulos/credito/aplicacion/prestamos";
import { LOAN_ID } from "@/lib/cadena/soroban";
import { firmaDe, operacionFirmada } from "@/lib/modulos/cuenta/aplicacion/operacion";
import { sincronizarEnSegundoPlano } from "@/lib/cadena/indexer";
import { confirmarPreparada } from "@/lib/cadena/transacciones";
import { leerJson } from "@/lib/comun/cuerpo";

export const POST = manejar(async (req: Request) => {
  const user = await exigirClienteActivo();
  const body = await leerJson(req);
  const parsed = pasoPrestamoSchema.safeParse(body);
  const firmada = firmaDe(body);
  if (!parsed.success || !firmada || !user.wallet) throw new ErrorApi("Falta la confirmación de la operación");
  const { applicationId, step } = parsed.data;
  const metodo = step === "deposit" ? "deposit_collateral" : "open_loan";
  const op = await operacionFirmada(user.wallet, firmada, LOAN_ID, { perfilId: user.id, entityId: applicationId, method: metodo });
  if (op.preparada.confirmed_at) {
    const previo = op.preparada.result as { hash?: string } | null;
    const hash = previo?.hash ?? op.clave;
    return Response.json({ ok: true, hash, link: linkTx(hash), ...(previo as object) });
  }
  const { app } = await solicitudParaActuar(applicationId, user);
  const r = await op.enviar();
  if (!r.ok) {
    console.error("[loans/submit] La red rechazó la operación", r.detail);
    throw new ErrorApi("La red no aceptó la operación y no se movió dinero. Intenta de nuevo en un momento", 502);
  }

  const id = r.returnValue !== undefined ? Number(r.returnValue as bigint) : null;
  await confirmarPreparada(op.clave, step === "deposit" ? { positionId: id, hash: r.hash ?? null } : { loanId: id, hash: r.hash ?? null });
  if (step === "deposit") {
    await auditar(user.id, "collateral_deposited", "loan_application", app.id, {
      position_id: id,
      tx_hash: r.hash,
      depositor: user.wallet,
    });
  } else {
    await auditar(user.id, "loan_opened", "loan_application", app.id, { loan_id: id, tx_hash: r.hash });
  }

  sincronizarEnSegundoPlano();

  return Response.json({
    ok: true,
    hash: r.hash,
    link: linkTx(r.hash),
    ...(step === "deposit" ? { positionId: id } : { loanId: id }),
  });
});
