import { createSign, createVerify, generateKeyPairSync } from "node:crypto";
import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import {
  argumentosDeCuenta,
  datosDeLlave,
  direccionDeCuenta,
  firmaCompacta,
  operacionCrearCuenta,
  salDeCredencial,
} from "./llave";

const ORDEN = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const CLAVE = publicKey.export({ format: "der", type: "spki" }).subarray(-65);
const CREDENCIAL = Buffer.from("credencial-de-prueba");
const DESPLEGADOR = Keypair.random().publicKey();
const VERIFICADOR = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
const WASM = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";

/** Arma un DER a mano para probar firmas con S alto. */
function der(r: bigint, s: bigint): Buffer {
  const entero = (n: bigint) => {
    let b = Buffer.from(n.toString(16).padStart(64, "0"), "hex");
    while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.subarray(1);
    if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
    return Buffer.concat([Buffer.from([0x02, b.length]), b]);
  };
  const cuerpo = Buffer.concat([entero(r), entero(s)]);
  return Buffer.concat([Buffer.from([0x30, cuerpo.length]), cuerpo]);
}

describe("cuenta con passkey", () => {
  it("guarda la clave seguida del id de la credencial", () => {
    const d = datosDeLlave(CLAVE, CREDENCIAL);
    expect(d.length).toBe(65 + CREDENCIAL.length);
    expect(d.subarray(0, 65).equals(CLAVE)).toBe(true);
    expect(() => datosDeLlave(CLAVE.subarray(1), CREDENCIAL)).toThrow(/P-256/);
    expect(() => datosDeLlave(CLAVE, Buffer.alloc(0))).toThrow(/id de la passkey/);
  });

  it("la misma passkey da siempre la misma dirección, y otra da otra", () => {
    const a = direccionDeCuenta(CREDENCIAL, DESPLEGADOR, Networks.TESTNET);
    expect(StrKey.isValidContract(a)).toBe(true);
    expect(direccionDeCuenta(CREDENCIAL, DESPLEGADOR, Networks.TESTNET)).toBe(a);
    expect(direccionDeCuenta(Buffer.from("otra"), DESPLEGADOR, Networks.TESTNET)).not.toBe(a);
    expect(direccionDeCuenta(CREDENCIAL, DESPLEGADOR, Networks.PUBLIC)).not.toBe(a);
  });

  // En el SDK 17 los valores XDR se leen por su forma JSON.
  const json = (v: unknown) => JSON.parse(JSON.stringify(v));

  it("el constructor recibe un firmante External con el verificador y la llave, sin políticas", () => {
    const [firmantes, politicas] = json(argumentosDeCuenta(VERIFICADOR, CLAVE, CREDENCIAL));
    expect(firmantes.vec).toEqual([
      { vec: [{ symbol: "External" }, { address: VERIFICADOR }, { bytes: datosDeLlave(CLAVE, CREDENCIAL).toString("hex") }] },
    ]);
    expect(politicas).toEqual({ map: [] });
  });

  it("la operación crea el WASM de la cuenta con la sal de la credencial", () => {
    const op = json(operacionCrearCuenta({ desplegador: DESPLEGADOR, wasmHash: WASM, verificador: VERIFICADOR, clave: CLAVE, credencial: CREDENCIAL }));
    const crear = op.body.invoke_host_function.host_function.create_contract_v2;
    expect(crear.executable).toEqual({ wasm: WASM });
    expect(crear.contract_id_preimage.address).toEqual({ address: DESPLEGADOR, salt: salDeCredencial(CREDENCIAL).toString("hex") });
    expect(crear.constructor_args).toEqual(json(argumentosDeCuenta(VERIFICADOR, CLAVE, CREDENCIAL)));
    expect(() => operacionCrearCuenta({ desplegador: DESPLEGADOR, wasmHash: "xyz", verificador: VERIFICADOR, clave: CLAVE, credencial: CREDENCIAL })).toThrow(/WASM/);
  });

  it("deja la firma en 64 bytes con S bajo y sigue siendo válida", () => {
    const mensaje = Buffer.from("desafío");
    const firma = createSign("sha256").update(mensaje).sign(privateKey);
    const r = BigInt("0x" + firmaCompacta(firma).subarray(0, 32).toString("hex"));
    const s = BigInt("0x" + firmaCompacta(firma).subarray(32).toString("hex"));
    for (const variante of [der(r, s), der(r, ORDEN - s)]) {
      const compacta = firmaCompacta(variante);
      expect(compacta.length).toBe(64);
      expect(BigInt("0x" + compacta.subarray(32).toString("hex")) <= ORDEN / 2n).toBe(true);
      const ok = createVerify("sha256").update(mensaje).verify({ key: publicKey, dsaEncoding: "ieee-p1363" }, compacta);
      expect(ok).toBe(true);
    }
  });

  it("rechaza firmas mal formadas", () => {
    expect(() => firmaCompacta(Buffer.from([1, 2, 3]))).toThrow(/mal formada/);
    expect(() => firmaCompacta(der(0n, 1n))).toThrow(/mal formada/);
    expect(() => firmaCompacta(der(1n, ORDEN))).toThrow(/mal formada/);
    const larga = Buffer.concat([der(5n, 7n), Buffer.from([0])]);
    expect(() => firmaCompacta(larga)).toThrow(/mal formada/);
  });
});
