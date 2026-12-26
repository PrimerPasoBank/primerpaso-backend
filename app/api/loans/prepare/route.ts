// Prepara la transacción de un paso del préstamo para firmarla con la wallet.
//  step "deposit": el estudiante o su garante bloquea la garantía en USDC.
//  step "open":    el estudiante firma la apertura; el operator de
//                  PrimerPaso co-firma en el servidor (la solicitud ya fue
//                  aprobada por un operador). La treasury desembolsa monto − 1%.
import { exigirClienteActivo, manejar, ErrorApi, periodoSegundos } from "@/lib/comun/api";
import { pasoPrestamoSchema } from "@/lib/seguridad/validation";
import { exigirIdentidad, solicitudParaActuar, posicionDeSolicitud } from "@/lib/creditos/prestamos";
import { LOAN_ID, aStroops, arg, leerPosicion, operatorKeypair } from "@/lib/cadena/soroban";
import { tieneTrustlineUsdc, balanceUsdc } from "@/lib/cadena/stellar";
import { dinero } from "@/lib/comun/format";
import { prepararOperacion } from "@/lib/modulos/cuenta/aplicacion/operacion";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

export const POST = manejar(async (req: Request) => {
  const user = await exigirClienteActivo();
  const parsed = pasoPrestamoSchema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  const { applicationId, step } = parsed.data;
  const { app, esEstudiante, walletEstudiante } = await solicitudParaActuar(applicationId, user);
  const wallet = user.wallet!;
  const posicion = await posicionDeSolicitud(app);

  if (step === "deposit") {
    exigirIdentidad(user);
    if (posicion) {
      const p = await leerPosicion(posicion);
      if (p && p.status === "Open") throw new ErrorApi("La garantía ya está depositada");
    }
    const monto = aStroops(app.collateral_amount);
    const saldo = await balanceUsdc(wallet);
    if (saldo < monto) {
      throw new ErrorApi(`La garantía es de ${dinero(monto)} y en tu cuenta te faltan ${dinero(monto - saldo)}`);
    }
    const op = await prepararOperacion(wallet, LOAN_ID, [arg.address(wallet), arg.address(walletEstudiante), arg.i128(monto)], {
      perfilId: user.id,
      entityId: app.id,
      method: "deposit_collateral",
    });
    return Response.json({ ...op, monto: Number(app.collateral_amount) });
  }

  // step === "open"
  if (!esEstudiante) throw new ErrorApi("La apertura la firma el estudiante", 403);
  if (!posicion) throw new ErrorApi("Primero hay que depositar la garantía");
  const p = await leerPosicion(posicion);
  if (!p || p.status !== "Open") throw new ErrorApi("La garantía no está disponible para abrir el préstamo");
  if (p.borrower !== wallet || aStroops(app.collateral_amount) !== p.amount) throw new ErrorApi("La garantía no corresponde a esta solicitud");
  if (!(await tieneTrustlineUsdc(wallet))) throw new ErrorApi("Tu cuenta anterior no puede recibir el crédito. Crea tu cuenta con passkey en Perfil");

  const periodo = periodoSegundos();
  const primerVencimiento = Math.floor(Date.now() / 1000) + periodo;
  const op = await prepararOperacion(
    wallet,
    LOAN_ID,
    [
      arg.address(operatorKeypair().publicKey()),
      arg.u64(posicion),
      arg.i128(aStroops(app.amount_usd)),
      arg.u32(app.installments),
      arg.u64(primerVencimiento),
      arg.u64(periodo),
    ],
    { perfilId: user.id, entityId: app.id, method: "open_loan" },
    [operatorKeypair()],
  );
  return Response.json({ ...op, primerVencimiento, periodo });
});
