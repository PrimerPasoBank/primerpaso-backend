// Inicio de la app: saldo leído de la red, últimos movimientos y la próxima
// cuota del crédito, si hay.
//
// Lo que no depende de otra cosa corre en paralelo. Con el lector único activo
// (producción) los movimientos ya están en la base, así que saldo, pendientes,
// movimientos y cuota salen a la vez. Sin él (desarrollo), los movimientos se
// importan después de leer el saldo, porque el saldo dice si hace falta.
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { saldoEnLedger } from "@/lib/cadena/pagos";
import { actualizarCuenta, lectorActivo, listarMovimientos } from "@/lib/pagos/movimientos";
import { proximaCuotaDe } from "@/lib/modulos/credito/aplicacion/cuota";
import { pendientesDe } from "@/lib/modulos/cuenta/aplicacion/pendientes";

const RECIENTES = 5;

export const GET = manejar(async () => {
  const user = await exigirCliente();
  const wallet = user.wallet;
  if (!wallet) throw new ErrorApi("Activa tu cuenta para continuar");
  const leerSaldo = () =>
    saldoEnLedger(wallet).catch(() => {
      throw new ErrorApi("No pudimos consultar tu saldo. Tu dinero está seguro; intenta de nuevo en un momento", 503);
    });
  const cuota = proximaCuotaDe(user);
  // Los pendientes viajan en la misma respuesta: el Inicio no hace otro pedido.
  const pendientes = pendientesDe(user);

  let saldo: bigint | null;
  let movimientos;
  if (lectorActivo()) {
    const [leido, , pagina] = await Promise.all([leerSaldo(), actualizarCuenta(user), listarMovimientos(user, { limite: RECIENTES })]);
    saldo = leido.saldo;
    movimientos = pagina.movimientos;
  } else {
    // Primero el saldo: si no cambió desde la última vez, no se leen eventos de la red.
    const leido = await leerSaldo();
    await actualizarCuenta(user, leido);
    saldo = leido.saldo;
    movimientos = (await listarMovimientos(user, { limite: RECIENTES })).movimientos;
  }
  // Sin activar todavía no puede recibir USDC.
  return Response.json({
    activa: saldo !== null,
    saldo: String(saldo ?? 0n),
    movimientos,
    proximaCuota: await cuota,
    pendientes: await pendientes,
  });
});
