// Inicio de la app: saldo leído de la red, últimos movimientos y la próxima
// cuota del crédito, si hay.
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { saldoEnLedger } from "@/lib/cadena/pagos";
import { actualizarCuenta, listarMovimientos } from "@/lib/pagos/movimientos";
import { proximaCuotaDe } from "@/lib/modulos/credito/aplicacion/cuota";

export const GET = manejar(async () => {
  const user = await exigirCliente();
  if (!user.wallet) throw new ErrorApi("Activa tu cuenta para continuar");
  // Primero el saldo: si no cambió desde la última vez, no se leen eventos de la red.
  const leido = await saldoEnLedger(user.wallet).catch(() => {
    throw new ErrorApi("No pudimos consultar tu saldo. Tu dinero está seguro; intenta de nuevo en un momento", 503);
  });
  await actualizarCuenta(user, leido);
  const saldo = leido.saldo;
  const [{ movimientos }, proximaCuota] = await Promise.all([listarMovimientos(user, { limite: 5 }), proximaCuotaDe(user)]);
  // Sin activar todavía no puede recibir USDC.
  return Response.json({ activa: saldo !== null, saldo: String(saldo ?? 0n), movimientos, proximaCuota });
});
