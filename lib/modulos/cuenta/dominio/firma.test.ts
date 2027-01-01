import { createHash, createSign, generateKeyPairSync } from "node:crypto";
import { Address, Keypair, Networks, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { autorizacionFirmada, base64url, credencialesDe, cuentaDe, resumenParaFirmar } from "./firma";
import { datosDeLlave } from "./llave";

const CUENTA = "CARM23GWITYWTWWQ7HKAZ74GH4TFO3UI6IBDAN4V2LWQMD6P3VGJSAK6";
const USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
const VERIFICADOR = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const CLAVE = publicKey.export({ format: "der", type: "spki" }).subarray(-65);
const CREDENCIAL = Buffer.from("credencial");
const json = (v: unknown) => JSON.parse(JSON.stringify(v));

/** Una autorización como la que devuelve la simulación de transfer(). */
function autorizacion(v2 = true): xdr.SorobanAuthorizationEntry {
  const credenciales = new xdr.SorobanAddressCredentials({
    address: Address.fromString(CUENTA).toScAddress(),
    nonce: 123456789n,
    signatureExpirationLedger: 0,
    signature: xdr.ScVal.scvVoid(),
  });
  return new xdr.SorobanAuthorizationEntry({
    credentials: v2
      ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(credenciales)
      : xdr.SorobanCredentials.sorobanCredentialsAddress(credenciales),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: Address.fromString(USDC).toScAddress(),
          functionName: "transfer",
          args: [
            Address.fromString(CUENTA).toScVal(),
            Address.fromString(Keypair.random().publicKey()).toScVal(),
            nativeToScVal(10_000_000n, { type: "i128" }),
          ],
        }),
      ),
      subInvocations: [],
    }),
  });
}

/** Lo que haría el navegador: firmar authenticatorData ‖ sha256(clientDataJSON). */
function asercion(desafio: Buffer) {
  const authenticatorData = Buffer.concat([createHash("sha256").update("localhost").digest(), Buffer.from([0x05, 0, 0, 0, 1])]);
  const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge: base64url(desafio), origin: "http://localhost:3000" }));
  const signature = createSign("sha256").update(Buffer.concat([authenticatorData, createHash("sha256").update(clientDataJSON).digest()])).sign(privateKey);
  return { authenticatorData, clientDataJSON, signature };
}

describe("firma de un envío con passkey", () => {
  it("el desafío depende de la autorización, el vencimiento, la red y las reglas", () => {
    const a = autorizacion();
    const base = resumenParaFirmar(a, 1000, Networks.TESTNET);
    expect(base).toHaveLength(32);
    expect(resumenParaFirmar(a, 1000, Networks.TESTNET).equals(base)).toBe(true);
    expect(resumenParaFirmar(a, 1001, Networks.TESTNET).equals(base)).toBe(false);
    expect(resumenParaFirmar(a, 1000, Networks.PUBLIC).equals(base)).toBe(false);
    expect(resumenParaFirmar(a, 1000, Networks.TESTNET, [1]).equals(base)).toBe(false);
  });

  it("rechaza un vencimiento inválido", () => {
    for (const v of [0, -1, 1.5, 2 ** 32]) expect(() => resumenParaFirmar(autorizacion(), v, Networks.TESTNET)).toThrow(/Vencimiento/);
  });

  it("arma la firma con la regla por defecto y la passkey como firmante", () => {
    const a = autorizacion();
    const desafio = resumenParaFirmar(a, 1000, Networks.TESTNET);
    const firmada = autorizacionFirmada(a, 1000, { verificador: VERIFICADOR, clave: CLAVE, credencial: CREDENCIAL }, asercion(desafio));
    const c = credencialesDe(firmada);
    expect(firmada.credentials.type).toBe("sorobanCredentialsAddressV2");
    expect(cuentaDe(firmada)).toBe(CUENTA);
    expect(json(c).nonce).toBe(json(credencialesDe(a)).nonce);
    expect(c.signatureExpirationLedger).toBe(1000);

    const [reglas, firmantes] = json(c.signature).map;
    expect(reglas).toEqual({ key: { symbol: "context_rule_ids" }, val: { vec: [{ u32: 0 }] } });
    expect(firmantes.key).toEqual({ symbol: "signers" });
    const [par] = firmantes.val.map;
    expect(par.key).toEqual({ vec: [{ symbol: "External" }, { address: VERIFICADOR }, { bytes: datosDeLlave(CLAVE, CREDENCIAL).toString("hex") }] });

    const datos = json(xdr.ScVal.fromXDR(Buffer.from(par.val.bytes, "hex")));
    const campos = Object.fromEntries(datos.map.map((e: { key: { symbol: string }; val: { bytes: string } }) => [e.key.symbol, e.val.bytes]));
    expect(Object.keys(campos)).toEqual(["authenticator_data", "client_data", "signature"]);
    expect(campos.signature).toHaveLength(128);
    expect(JSON.parse(Buffer.from(campos.client_data, "hex").toString()).challenge).toBe(base64url(desafio));
  });

  it("respeta la versión de las credenciales que devolvió la simulación", () => {
    const a = autorizacion(false);
    const firmada = autorizacionFirmada(a, 5, { verificador: VERIFICADOR, clave: CLAVE, credencial: CREDENCIAL }, asercion(resumenParaFirmar(a, 5, Networks.TESTNET)));
    expect(firmada.credentials.type).toBe("sorobanCredentialsAddress");
  });

  it("manda una regla por cada llamada autorizada, también las anidadas", () => {
    // Como deposit_collateral o repay: el contrato y, dentro, la transferencia.
    const a = autorizacion();
    const hija = autorizacion().rootInvocation;
    const conHija = new xdr.SorobanAuthorizationEntry({
      credentials: a.credentials,
      rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: a.rootInvocation.function, subInvocations: [hija] }),
    });
    const desafio = resumenParaFirmar(conHija, 5, Networks.TESTNET);
    expect(desafio.equals(resumenParaFirmar(conHija, 5, Networks.TESTNET, [0, 0]))).toBe(true);
    const firmada = autorizacionFirmada(conHija, 5, { verificador: VERIFICADOR, clave: CLAVE, credencial: CREDENCIAL }, asercion(desafio));
    const [reglas] = json(credencialesDe(firmada).signature).map;
    expect(reglas.val).toEqual({ vec: [{ u32: 0 }, { u32: 0 }] });
  });
});
