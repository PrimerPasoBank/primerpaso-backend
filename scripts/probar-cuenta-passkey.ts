// Prueba real en testnet de las cuentas con passkey, con una passkey simulada
// en Node (P-256). Crea dos cuentas, envía entre ellas, repite el envío para
// comprobar que no se paga dos veces y firma otro desafío para comprobar que
// se rechaza. Uso: npm run cuenta:probar
import { createHash, createSign, generateKeyPairSync, randomBytes, type KeyObject } from "node:crypto";
import { Account, Address, Contract, Keypair, nativeToScVal, rpc, TransactionBuilder } from "@stellar/stellar-sdk";
import { NETWORK_PASSPHRASE, USDC_CONTRACT_ID, enviarYEsperar, rpcServer, simularLectura } from "@/lib/cadena/stellar";
import { crearCuentaEnRed, enviarFirmado, ErrorDeRed, prepararEnvio } from "@/lib/modulos/cuenta/adaptadores/red";
import { base64url } from "@/lib/modulos/cuenta/dominio/firma";

type Passkey = { clave: Buffer; credencial: Buffer; privada: KeyObject };

function nuevaPasskey(): Passkey {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return { clave: publicKey.export({ format: "der", type: "spki" }).subarray(-65), credencial: randomBytes(20), privada: privateKey };
}

/** Lo que haría el navegador con navigator.credentials.get. */
function firmar(p: Passkey, desafio: string) {
  const authenticatorData = Buffer.concat([createHash("sha256").update("localhost").digest(), Buffer.from([0x05, 0, 0, 0, 1])]);
  const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge: desafio, origin: "http://localhost:3000" }));
  const signature = createSign("sha256")
    .update(Buffer.concat([authenticatorData, createHash("sha256").update(clientDataJSON).digest()]))
    .sign(p.privada);
  return { authenticatorData, clientDataJSON, signature };
}

async function acuñar(destino: string, stroops: bigint) {
  const emisor = Keypair.fromSecret(process.env.USDC_ISSUER_SECRET ?? "");
  const server = rpcServer();
  const c = await server.getAccount(emisor.publicKey());
  const tx = new TransactionBuilder(new Account(c.accountId(), c.sequenceNumber()), { fee: "100", networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(new Contract(USDC_CONTRACT_ID).call("mint", Address.fromString(destino).toScVal(), nativeToScVal(stroops, { type: "i128" })))
    .setTimeout(60)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  const lista = rpc.assembleTransaction(tx, sim).build();
  lista.sign(emisor);
  return enviarYEsperar(lista);
}

const saldo = async (d: string) => BigInt((await simularLectura(USDC_CONTRACT_ID, "balance", [Address.fromString(d).toScVal()])) as bigint);
const paso = (ok: boolean, texto: string) => {
  console.log(`${ok ? "✔" : "✘"} ${texto}`);
  if (!ok) process.exitCode = 1;
};

async function main() {
  const [pa, pb] = [nuevaPasskey(), nuevaPasskey()];
  const a = await crearCuentaEnRed(pa.clave, pa.credencial);
  const b = await crearCuentaEnRed(pb.clave, pb.credencial);
  paso(a.resultado.ok && b.resultado.ok, `cuentas creadas: ${a.direccion} y ${b.direccion}`);

  paso((await acuñar(a.direccion, 20_000_000n)).ok, "2 USDC de prueba en la cuenta A");

  const preparado = await prepararEnvio(a.direccion, b.direccion, 10_000_000n);
  const asercion = firmar(pa, preparado.desafio);
  const envio = await enviarFirmado(preparado, pa, asercion);
  paso(envio.ok, `A envió 1 USDC a B firmando con la passkey (${envio.hash})`);

  const repetido = await enviarFirmado(preparado, pa, asercion).catch((e) => e);
  paso(repetido instanceof ErrorDeRed || repetido?.ok === false, "repetir el mismo envío no paga dos veces");

  const otro = await prepararEnvio(a.direccion, b.direccion, 5_000_000n);
  const ajena = await enviarFirmado(otro, pa, firmar(pa, base64url(randomBytes(32)))).catch((e) => e);
  paso(ajena instanceof ErrorDeRed, "una firma de otro desafío se rechaza antes de pagar comisión");

  const [sa, sb] = [await saldo(a.direccion), await saldo(b.direccion)];
  paso(sa === 10_000_000n && sb === 10_000_000n, `saldos finales: A ${sa}, B ${sb} (stroops)`);
}

main().catch((e) => {
  console.error("Falló la prueba:", e instanceof ErrorDeRed ? e.detalle.slice(0, 500) : e);
  process.exitCode = 1;
});
