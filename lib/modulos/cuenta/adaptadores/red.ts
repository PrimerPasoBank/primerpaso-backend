// Cuentas con passkey en la red: crear la cuenta, preparar un envío y
// enviarlo ya firmado. Quien paga la comisión es el desplegador (testnet);
// con Channels, la paga el servicio y esta parte no cambia.
import "server-only";
import { Account, Address, authorizeEntry, Keypair, nativeToScVal, Operation, rpc, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { NETWORK_PASSPHRASE, USDC_CONTRACT_ID, conReintentos, rpcServer } from "@/lib/cadena/stellar";
import { remitente, type ResultadoEnvio } from "@/lib/cadena/remitente";
import { configCuenta, desplegador } from "../config";
import { direccionDeCuenta, operacionCrearCuenta } from "../dominio/llave";
import { autorizacionFirmada, base64url, credencialesDe, cuentaDe, resumenParaFirmar, type Asercion } from "../dominio/firma";

/** Unos 30 minutos de ledgers (~5 s cada uno) para firmar con la passkey. */
export const LEDGERS_PARA_FIRMAR = 360;

const aB64 = (v: { toXDR(): Uint8Array }) => Buffer.from(v.toXDR()).toString("base64");

async function simularYFirmar(pagador: Keypair, op: xdr.Operation) {
  const server = rpcServer();
  const c = await conReintentos(() => server.getAccount(pagador.publicKey()));
  const tx = new TransactionBuilder(new Account(c.accountId(), c.sequenceNumber()), { fee: "100", networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(op)
    .setTimeout(120)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new ErrorDeRed(sim.error);
  return { sim, tx };
}

export class ErrorDeRed extends Error {
  constructor(public detalle: string) {
    super("La red rechazó la operación.");
  }
}

/** Crea la cuenta de la passkey y devuelve su dirección C…. */
export async function crearCuentaEnRed(clave: Uint8Array, credencial: Uint8Array): Promise<{ direccion: string; resultado: ResultadoEnvio }> {
  const cfg = configCuenta();
  const pagador = desplegador();
  const direccion = direccionDeCuenta(credencial, pagador.publicKey(), NETWORK_PASSPHRASE);
  const op = operacionCrearCuenta({ desplegador: pagador.publicKey(), wasmHash: cfg.wasmHash, verificador: cfg.verificador, clave, credencial });
  const { sim, tx } = await simularYFirmar(pagador, op);
  const lista = rpc.assembleTransaction(tx, sim).build();
  lista.sign(pagador);
  const resultado = await remitente().enviar(lista);
  if (resultado.ok && resultado.returnValue !== direccion) throw new Error("La red creó una cuenta con otra dirección.");
  return { direccion, resultado };
}

function funcionTransferir(de: string, para: string, stroops: bigint): xdr.HostFunction {
  return xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({
      contractAddress: Address.fromString(USDC_CONTRACT_ID).toScAddress(),
      functionName: "transfer",
      args: [Address.fromString(de).toScVal(), Address.fromString(para).toScVal(), nativeToScVal(stroops, { type: "i128" })],
    }),
  );
}

export type EnvioPreparado = {
  /** La función y la autorización sin firmar, en base64. Quedan en el servidor. */
  func: string;
  auth: string;
  /** Ledger hasta el que vale la firma. */
  vence: number;
  /** Lo que firma la passkey, en base64url. */
  desafio: string;
};

/** Arma el envío de USDC de una cuenta con passkey y el desafío a firmar. */
export async function prepararEnvio(de: string, para: string, stroops: bigint): Promise<EnvioPreparado> {
  if (stroops <= 0n) throw new Error("El monto debe ser mayor a cero.");
  const func = funcionTransferir(de, para, stroops);
  const { sim } = await simularYFirmar(desplegador(), Operation.invokeHostFunction({ func, auth: [] }));
  const auths = sim.result?.auth ?? [];
  if (auths.length !== 1 || cuentaDe(auths[0]) !== de) throw new Error("El envío pide una autorización inesperada.");
  const vence = sim.latestLedger + LEDGERS_PARA_FIRMAR;
  return { func: aB64(func), auth: aB64(auths[0]), vence, desafio: base64url(resumenParaFirmar(auths[0], vence, NETWORK_PASSPHRASE)) };
}

/** El nonce de la autorización: la red acepta cada uno una sola vez. */
export function nonceDe(p: Pick<EnvioPreparado, "auth">): string {
  return String(credencialesDe(xdr.SorobanAuthorizationEntry.fromXDR(Buffer.from(p.auth, "base64"))).nonce);
}

/**
 * Pone la firma de la passkey sobre la copia del servidor y lo envía. La
 * simulación comprueba la firma antes de pagar comisión. `antesDeEnviar`
 * recibe el hash para guardarlo antes de que la transacción salga.
 */
export async function enviarFirmado(
  p: EnvioPreparado,
  llave: { clave: Uint8Array; credencial: Uint8Array },
  asercion: Asercion,
  antesDeEnviar?: (hash: string) => Promise<void>,
): Promise<ResultadoEnvio> {
  const { verificador } = configCuenta();
  const func = xdr.HostFunction.fromXDR(Buffer.from(p.func, "base64"));
  const auth = xdr.SorobanAuthorizationEntry.fromXDR(Buffer.from(p.auth, "base64"));
  const firmada = autorizacionFirmada(auth, p.vence, { verificador, ...llave }, asercion);
  const pagador = desplegador();
  const { sim, tx } = await simularYFirmar(pagador, Operation.invokeHostFunction({ func, auth: [firmada] }));
  const lista = rpc.assembleTransaction(tx, sim).build();
  lista.sign(pagador);
  await antesDeEnviar?.(Buffer.from(lista.hash()).toString("hex"));
  return remitente().enviar(lista);
}

/** El desafío de un envío ya preparado (es siempre el mismo). */
export function desafioDe(p: { auth: string; vence: number }): string {
  return base64url(resumenParaFirmar(xdr.SorobanAuthorizationEntry.fromXDR(Buffer.from(p.auth, "base64")), p.vence, NETWORK_PASSPHRASE));
}

export type InvocacionPreparada = {
  func: string;
  /** Todas las autorizaciones; la de la cuenta va sin firmar. */
  auth: string[];
  /** Cuál de ellas firma la passkey. */
  indice: number;
  vence: number;
  desafio: string;
};

/**
 * Prepara una llamada a un contrato que debe autorizar la cuenta con passkey
 * (préstamo, pago de cuota, rescate…). Las autorizaciones de las llaves del
 * servidor (por ejemplo, el operador) se firman aquí mismo.
 */
export async function prepararInvocacion(
  cuenta: string,
  contrato: string,
  metodo: string,
  args: xdr.ScVal[],
  firmantesServidor: Keypair[] = [],
): Promise<InvocacionPreparada> {
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({ contractAddress: Address.fromString(contrato).toScAddress(), functionName: metodo, args }),
  );
  const { sim } = await simularYFirmar(desplegador(), Operation.invokeHostFunction({ func, auth: [] }));
  const vence = sim.latestLedger + LEDGERS_PARA_FIRMAR;
  const servidor = new Map(firmantesServidor.map((k) => [k.publicKey(), k]));
  let indice = -1;
  const auth = await Promise.all(
    (sim.result?.auth ?? []).map(async (a, i) => {
      // Si quien firma también paga la comisión (operador = desplegador en
      // testnet), su autorización va en la firma de la transacción.
      if (a.credentials.type === "sorobanCredentialsSourceAccount") {
        if (!servidor.has(desplegador().publicKey())) throw new Error("La operación pide una firma inesperada de quien paga.");
        return a;
      }
      const quien = cuentaDe(a);
      if (quien === cuenta) {
        if (indice >= 0) throw new Error("La operación pide más de una firma de la cuenta.");
        indice = i;
        return a;
      }
      const kp = servidor.get(quien);
      if (!kp) throw new Error(`La operación pide una firma inesperada (${quien}).`);
      return authorizeEntry(a, kp, vence, NETWORK_PASSPHRASE);
    }),
  );
  if (indice < 0) throw new Error("La operación no necesita la firma de la cuenta.");
  return {
    func: aB64(func),
    auth: auth.map(aB64),
    indice,
    vence,
    desafio: base64url(resumenParaFirmar(auth[indice], vence, NETWORK_PASSPHRASE)),
  };
}

/** Pone la firma de la passkey en su autorización y envía la llamada. */
export async function enviarInvocacion(
  p: Omit<InvocacionPreparada, "desafio">,
  llave: { clave: Uint8Array; credencial: Uint8Array },
  asercion: Asercion,
): Promise<ResultadoEnvio> {
  const { verificador } = configCuenta();
  const func = xdr.HostFunction.fromXDR(Buffer.from(p.func, "base64"));
  const auth = p.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(Buffer.from(a, "base64")));
  auth[p.indice] = autorizacionFirmada(auth[p.indice], p.vence, { verificador, ...llave }, asercion);
  const pagador = desplegador();
  const { sim, tx } = await simularYFirmar(pagador, Operation.invokeHostFunction({ func, auth }));
  const lista = rpc.assembleTransaction(tx, sim).build();
  lista.sign(pagador);
  return remitente().enviar(lista);
}
