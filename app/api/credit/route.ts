// Perfil crediticio propio (puntaje, historial y credencial) desde la cadena,
// la explicación del puntaje en palabras y el saldo USDC de la wallet.
import { exigirUsuario, manejar, ErrorApi } from "@/lib/comun/api";
import { perfilCrediticio } from "@/lib/cadena/credito";
import { balanceUsdc } from "@/lib/cadena/stellar";
import { aUsdc } from "@/lib/cadena/soroban";
import { explicarPuntaje } from "@/lib/modulos/credito/dominio/puntaje";

export const GET = manejar(async () => {
  const user = await exigirUsuario();
  if (!user.wallet) throw new ErrorApi("Primero crea tu cuenta en Perfil");
  const [perfil, saldo] = await Promise.all([perfilCrediticio(user.wallet), balanceUsdc(user.wallet)]);
  return Response.json({ perfil, explicacion: explicarPuntaje(perfil), saldoUsdc: aUsdc(saldo) });
});
