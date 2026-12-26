// Pagos de USDC en Stellar: una transacción con una sola operación de pago, que
// firma quien envía. El servidor nunca tiene la llave ni el dinero.
import "server-only";
import { Address, BASE_FEE, Keypair, Operation, scValToNative, StrKey, TransactionBuilder, xdr as X, type Transaction } from "@stellar/stellar-sdk";
import { NETWORK_PASSPHRASE, USDC_CONTRACT_ID, conReintentos, rpcServer, usdcAsset } from "@/lib/cadena/stellar";
import { stroopsADecimal } from "@/lib/pagos/montos";
import { ErrorApi } from "@/lib/comun/errores";

/** Tiempo para revisar y firmar. Después la red ya no acepta la transacción. */
const SEGUNDOS_PARA_FIRMAR = 180;

type Pago = { origen: string; destino: string; stroops: bigint };

export const hashDe = (tx: Transaction) => Buffer.from(tx.hash()).toString("hex");

/**
 * Saldo en stroops, o null si la cuenta aún no puede recibir USDC. A diferencia
 * de balanceUsdc, lanza si la red no responde: "no sé" no es "no tiene".
 */
export async function saldoUsdcConfirmado(address: string): Promise<bigint | null> {
  return (await saldoEnLedger(address)).saldo;
}

/** Saldo y el ledger en que se leyó (para saber si los eventos ya llegaron ahí). */
export async function saldoEnLedger(address: string): Promise<{ saldo: bigint | null; ledger: number }> {
  if (StrKey.isValidContract(address)) return saldoDeContrato(address);
  const usdc = await usdcAsset();
  const key = X.LedgerKey.trustline(
    new X.LedgerKeyTrustLine({
      accountId: Keypair.fromPublicKey(address).xdrAccountId(),
      asset: usdc.toTrustLineXdrObject(),
    }),
  );
  const { entries, latestLedger } = await conReintentos(() => rpcServer().getLedgerEntries(key));
  const val = entries[0]?.val;
  return { saldo: val?.type === "trustline" ? BigInt(val.value.balance) : null, ledger: latestLedger };
}

/** Dónde guarda el contrato del USDC el saldo de una dirección: Balance(dirección). */
export function claveDeSaldo(address: string): X.LedgerKey {
  return X.LedgerKey.contractData(
    new X.LedgerKeyContractData({
      contract: Address.fromString(USDC_CONTRACT_ID).toScAddress(),
      key: X.ScVal.scvVec([X.ScVal.scvSymbol("Balance"), Address.fromString(address).toScVal()]),
      durability: X.ContractDataDurability.persistent,
    }),
  );
}

/** El monto de una entrada de saldo del contrato del USDC ({ amount, authorized, clawback }). */
export function montoDeEntrada(valor: X.ScVal | undefined): bigint {
  if (!valor) return 0n;
  const v = scValToNative(valor) as { amount?: bigint } | bigint;
  return typeof v === "bigint" ? v : BigInt(v.amount ?? 0n);
}

/**
 * Una cuenta C… (passkey) guarda el USDC dentro del contrato del USDC. Sin
 * entrada, el saldo es 0: no hay paso de activar la cuenta.
 */
async function saldoDeContrato(address: string): Promise<{ saldo: bigint; ledger: number }> {
  const { entries, latestLedger } = await conReintentos(() => rpcServer().getLedgerEntries(claveDeSaldo(address)));
  const val = entries[0]?.val;
  return { saldo: val?.type === "contractData" ? montoDeEntrada(val.value.val) : 0n, ledger: latestLedger };
}

export async function construirPagoUsdc({ origen, destino, stroops }: Pago) {
  const cuenta = await conReintentos(() => rpcServer().getAccount(origen));
  const tx = new TransactionBuilder(cuenta, { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(Operation.payment({ destination: destino, asset: await usdcAsset(), amount: stroopsADecimal(stroops) }))
    .setTimeout(SEGUNDOS_PARA_FIRMAR)
    .build();
  return { xdr: tx.toXDR(), hash: hashDe(tx), vence: new Date(Number(tx.timeBounds!.maxTime) * 1000) };
}

/** Comprueba que el XDR sea exactamente este pago, sin nada más. */
export async function validarPago(xdr: string, { origen, destino, stroops }: Pago): Promise<Transaction> {
  const invalida = () => new ErrorApi("La firma no corresponde a este envío. Vuelve a prepararlo", 403);
  let tx;
  try {
    tx = TransactionBuilder.fromXDR(xdr, NETWORK_PASSPHRASE);
  } catch {
    throw invalida();
  }
  if ("innerTransaction" in tx) throw invalida();
  const op = tx.operations[0];
  if (
    tx.source !== origen ||
    tx.operations.length !== 1 ||
    op.type !== "payment" ||
    (op.source && op.source !== origen) ||
    op.destination !== destino ||
    op.amount !== stroopsADecimal(stroops) ||
    !op.asset.equals(await usdcAsset())
  ) {
    throw invalida();
  }
  return tx;
}

export type EstadoEnRed = "confirmado" | "fallido" | "pendiente" | "vencido" | "desconocido";

/**
 * Qué pasó con una transacción. "vencido" significa que es seguro que no entró:
 * el reloj de la red ya pasó su vencimiento y el RPC conserva todo ese periodo.
 */
export async function estadoEnRed(hash: string, { creado, vence }: { creado: Date; vence: Date }): Promise<EstadoEnRed> {
  const r = await conReintentos(() => rpcServer().getTransaction(hash));
  if (r.status === "SUCCESS") return "confirmado";
  if (r.status === "FAILED") return "fallido";
  if (Number(r.oldestLedgerCloseTime) * 1000 > creado.getTime()) return "desconocido";
  return Number(r.latestLedgerCloseTime) * 1000 > vence.getTime() ? "vencido" : "pendiente";
}
