// Envía el pago ya firmado (wallet o passkey); la caché se actualiza en segundo plano.
import { exigirCliente, manejar, ErrorApi, auditar, linkTx } from "@/lib/comun/api";
import { pagoSchema } from "@/lib/seguridad/validation";
import { LOAN_ID } from "@/lib/cadena/soroban";
import { firmaDe, operacionFirmada } from "@/lib/modulos/cuenta/aplicacion/operacion";
import { sincronizarEnSegundoPlano } from "@/lib/cadena/indexer";
import { confirmarPreparada } from "@/lib/cadena/transacciones";
import { leerJson } from "@/lib/comun/cuerpo";

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const body = await leerJson(req);
  const parsed = pagoSchema.safeParse(body);
  const firmada = firmaDe(body);
  if (!parsed.success || !firmada || !user.wallet) throw new ErrorApi("Falta la confirmación del pago");

  const op = await operacionFirmada(user.wallet, firmada, LOAN_ID, { perfilId: user.id, entityId: String(parsed.data.loanId), method: "repay" });
  if (op.preparada.confirmed_at) {
    const hash = (op.preparada.result as { hash?: string } | null)?.hash ?? op.clave;
    return Response.json({ ok: true, hash, link: linkTx(hash) });
  }
  const r = await op.enviar();
  if (!r.ok) {
    console.error("[payments/submit] La red rechazó el pago de la cuota", r.detail);
    throw new ErrorApi("La red no aceptó el pago y tu dinero sigue en tu cuenta. Intenta de nuevo en un momento", 502);
  }
  await confirmarPreparada(op.clave, { hash: r.hash ?? null });

  await auditar(user.id, "payment_submitted", "loan", String(parsed.data.loanId), { tx_hash: r.hash });
  sincronizarEnSegundoPlano();
  return Response.json({ ok: true, hash: r.hash, link: linkTx(r.hash) });
});
