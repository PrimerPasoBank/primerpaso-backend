// Envía el pago ya firmado con la wallet; la caché se actualiza en segundo plano.
import { exigirCliente, manejar, ErrorApi, auditar, linkTx } from "@/lib/comun/api";
import { pagoSchema } from "@/lib/seguridad/validation";
import { LOAN_ID, validarXdr } from "@/lib/cadena/soroban";
import { remitente } from "@/lib/cadena/remitente";
import { sincronizarEnSegundoPlano } from "@/lib/cadena/indexer";
import { exigirPreparada, confirmarPreparada } from "@/lib/cadena/transacciones";

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const parsed = pagoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success || !parsed.data.signedXdr) throw new ErrorApi("Falta la transacción firmada");

  const tx = validarXdr(parsed.data.signedXdr, LOAN_ID, "repay", user.wallet ?? "");
  const hash = Buffer.from(tx.hash()).toString("hex");
  const preparada = await exigirPreparada(hash, user.id, String(parsed.data.loanId), "repay");
  if (preparada.confirmed_at) return Response.json({ ok: true, hash, link: linkTx(hash) });
  const r = await remitente().enviar(tx);
  if (!r.ok) throw new ErrorApi(`El pago falló (${r.detail ?? "sin detalle"})`, 502);
  await confirmarPreparada(hash, {});

  await auditar(user.id, "payment_submitted", "loan", String(parsed.data.loanId), { tx_hash: r.hash });
  sincronizarEnSegundoPlano();
  return Response.json({ ok: true, hash: r.hash, link: linkTx(r.hash) });
});
