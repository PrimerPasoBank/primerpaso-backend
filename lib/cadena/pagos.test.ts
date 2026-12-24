import { describe, expect, it, vi } from "vitest";
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal } from "@stellar/stellar-sdk";

const USDC = new Asset("USDC", Keypair.random().publicKey());
const red = vi.hoisted(() => ({ tx: {} as Record<string, unknown>, entradas: [] as unknown[] }));
vi.mock("@/lib/cadena/stellar", () => ({
  NETWORK_PASSPHRASE: "Test SDF Network ; September 2015",
  USDC_CONTRACT_ID: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  usdcAsset: async () => USDC,
  conReintentos: (fn: () => unknown) => fn(),
  rpcServer: () => ({
    getTransaction: async () => red.tx,
    getLedgerEntries: async () => ({ entries: red.entradas, latestLedger: 77 }),
  }),
}));
const { claveDeSaldo, estadoEnRed, montoDeEntrada, saldoEnLedger, validarPago } = await import("@/lib/cadena/pagos");

const [ana, carlos, otro] = [Keypair.random(), Keypair.random(), Keypair.random()];
const esperado = { origen: ana.publicKey(), destino: carlos.publicKey(), stroops: 205_000_000n };
const pago = (c: { destination?: string; asset?: Asset; amount?: string; source?: string } = {}) =>
  Operation.payment({ destination: carlos.publicKey(), asset: USDC, amount: "20.5", ...c });
function xdr(ops = [pago()], fuente = ana) {
  const b = new TransactionBuilder(new Account(fuente.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET });
  ops.forEach((o) => b.addOperation(o));
  return b.setTimeout(180).build().toXDR();
}

describe("validarPago", () => {
  it("acepta exactamente el pago preparado", async () => {
    await expect(validarPago(xdr(), esperado)).resolves.toBeTruthy();
  });

  it.each([
    ["otro destino", () => xdr([pago({ destination: otro.publicKey() })])],
    ["otro monto", () => xdr([pago({ amount: "20.5000001" })])],
    ["otro activo", () => xdr([pago({ asset: new Asset("USDC", otro.publicKey()) })])],
    ["XLM en vez de USDC", () => xdr([pago({ asset: Asset.native() })])],
    ["otra cuenta de origen", () => xdr([pago()], otro)],
    ["otra cuenta en la operación", () => xdr([pago({ source: otro.publicKey() })])],
    ["operaciones extra", () => xdr([pago(), pago()])],
    ["otro tipo de operación", () => xdr([Operation.accountMerge({ destination: carlos.publicKey() })])],
    ["texto que no es una transacción", () => "hola"],
  ])("rechaza %s", async (_, crear) => {
    await expect(validarPago(crear(), esperado)).rejects.toThrow("no corresponde");
  });
});

describe("estadoEnRed", () => {
  const vence = new Date(1_000_000 * 1000);
  it.each([
    ["confirmado", { status: "SUCCESS" }, "confirmado"],
    ["fallido", { status: "FAILED" }, "fallido"],
    ["aún puede entrar", { status: "NOT_FOUND", oldestLedgerCloseTime: 900_000, latestLedgerCloseTime: 999_999 }, "pendiente"],
    ["venció sin entrar", { status: "NOT_FOUND", oldestLedgerCloseTime: 900_000, latestLedgerCloseTime: 1_000_001 }, "vencido"],
    // El RPC ya borró ese periodo: no se puede afirmar que el dinero no salió.
    ["demasiado antiguo para saberlo", { status: "NOT_FOUND", oldestLedgerCloseTime: 1_000_500, latestLedgerCloseTime: 2_000_000 }, "desconocido"],
  ])("%s", async (_, tx, estado) => {
    red.tx = tx;
    expect(await estadoEnRed("h", { creado: new Date(950_000 * 1000), vence })).toBe(estado);
  });
});

describe("saldo de una cuenta con passkey (C…)", () => {
  const C = "CARM23GWITYWTWWQ7HKAZ74GH4TFO3UI6IBDAN4V2LWQMD6P3VGJSAK6";
  const entrada = (amount: bigint) =>
    nativeToScVal({ amount, authorized: true, clawback: false }, { type: { amount: ["symbol", "i128"], authorized: ["symbol", null], clawback: ["symbol", null] } });

  it("busca Balance(dirección) en el contrato del USDC", () => {
    const k = JSON.parse(JSON.stringify(claveDeSaldo(C)));
    expect(k.contract_data.key).toEqual({ vec: [{ symbol: "Balance" }, { address: C }] });
    expect(k.contract_data.durability).toBe("persistent");
  });

  it("lee el monto de la entrada, y 0 si no hay entrada", () => {
    expect(montoDeEntrada(entrada(12_500_000n))).toBe(12_500_000n);
    expect(montoDeEntrada(undefined)).toBe(0n);
  });

  it("sin entrada el saldo es 0, no 'sin activar'", async () => {
    red.entradas = [];
    await expect(saldoEnLedger(C)).resolves.toEqual({ saldo: 0n, ledger: 77 });
    red.entradas = [{ val: { type: "contractData", value: { val: entrada(30_000_000n) } } }];
    await expect(saldoEnLedger(C)).resolves.toEqual({ saldo: 30_000_000n, ledger: 77 });
  });
});
