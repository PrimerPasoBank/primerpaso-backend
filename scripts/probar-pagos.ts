// Prueba en Testnet los pagos reales de la app: dos cuentas nuevas, un envío de
// USDC firmado por quien envía y los casos que no deben pasar. No usa la base.
//
// Uso (desde app/):  npm run pagos:probar
// Requiere NEXT_PUBLIC_USDC_CONTRACT_ID, SEP10_SERVER_SECRET y USDC_ISSUER_SECRET.
import assert from "node:assert/strict";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import * as red from "../lib/cadena/stellar";
import * as pagos from "../lib/cadena/pagos";

if (process.env.NEXT_PUBLIC_STELLAR_NETWORK === "PUBLIC") throw new Error("Solo en Testnet");

function firmar(xdr: string, k: Keypair) {
  const tx = TransactionBuilder.fromXDR(xdr, red.NETWORK_PASSPHRASE);
  tx.sign(k);
  return tx.toXDR();
}

async function main() {
  const [ana, carlos] = [Keypair.random(), Keypair.random()];
  for (const k of [ana, carlos]) {
    const r = await red.fundWithFriendbot(k.publicKey());
    assert.ok(r.ok, r.detail);
    assert.equal(await pagos.saldoUsdcConfirmado(k.publicKey()), null, "sin activar no puede recibir");
    assert.ok((await red.enviarXdrFirmado(firmar(await red.construirTrustlineXdr(k.publicKey()), k))).ok);
  }
  const acuñado = await red.enviarUsdcDePrueba(ana.publicKey(), "50");
  assert.ok(acuñado.ok, acuñado.detail);
  console.log("ok  dos cuentas activas, una con 50 USDC");

  const datos = { origen: ana.publicKey(), destino: carlos.publicKey(), stroops: 205_000_000n };
  const creado = new Date();
  const p = await pagos.construirPagoUsdc(datos);
  assert.equal(await pagos.estadoEnRed(p.hash, { creado, vence: p.vence }), "pendiente");
  const tx = await pagos.validarPago(firmar(p.xdr, ana), datos);
  assert.equal(pagos.hashDe(tx), p.hash, "firmar no cambia el hash");
  const r = await red.enviarYEsperar(tx);
  assert.ok(r.ok, r.detail);
  assert.equal(await pagos.saldoUsdcConfirmado(carlos.publicKey()), 205_000_000n);
  console.log("ok  20,50 USDC enviados:", red.linkTx(p.hash));

  await red.enviarYEsperar(tx);
  assert.equal(await pagos.estadoEnRed(p.hash, { creado, vence: p.vence }), "confirmado");
  assert.equal(await pagos.saldoUsdcConfirmado(carlos.publicKey()), 205_000_000n);
  console.log("ok  reenviar la misma transacción no paga dos veces");

  const ajena = await pagos.construirPagoUsdc(datos);
  assert.equal((await red.enviarYEsperar(await pagos.validarPago(firmar(ajena.xdr, carlos), datos))).ok, false);
  assert.equal(await pagos.saldoUsdcConfirmado(carlos.publicKey()), 205_000_000n);
  console.log("ok  la red rechaza un envío que no firmó su dueña");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
