// La cuenta de dinero con passkey: un contrato de cuenta de OpenZeppelin
// (stellar-accounts v0.8) con la passkey como único firmante. Reglas puras,
// sin red: armar la creación, calcular la dirección y preparar la firma.
import { Address, hash, Operation, StrKey, xdr } from "@stellar/stellar-sdk";

/** Clave pública secp256r1 sin comprimir: 0x04 ‖ x ‖ y. */
export const LARGO_CLAVE = 65;
const ORDEN_P256 = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;

export function esClaveP256(clave: Uint8Array): boolean {
  return clave.length === LARGO_CLAVE && clave[0] === 0x04;
}

/** Lo que guarda el contrato del firmante: la clave y luego el id de la credencial. */
export function datosDeLlave(clave: Uint8Array, credencial: Uint8Array): Buffer {
  if (!esClaveP256(clave)) throw new Error("La passkey no entregó una clave P-256 válida.");
  if (credencial.length === 0) throw new Error("Falta el id de la passkey.");
  return Buffer.concat([clave, credencial]);
}

/** La sal sale de la credencial: la misma passkey siempre da la misma cuenta. */
export function salDeCredencial(credencial: Uint8Array): Buffer {
  return Buffer.from(hash(Buffer.from(credencial)));
}

/** Dirección C… que tendrá la cuenta, antes de crearla. */
export function direccionDeCuenta(credencial: Uint8Array, desplegador: string, red: string): string {
  const preimagen = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(Buffer.from(red)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({
          address: Address.fromString(desplegador).toScAddress(),
          salt: salDeCredencial(credencial),
        }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimagen.toXDR()));
}

/**
 * Argumentos del constructor de la cuenta: un firmante `External(verificador,
 * datos)` y, por ahora, ninguna política.
 */
export function argumentosDeCuenta(verificador: string, clave: Uint8Array, credencial: Uint8Array): xdr.ScVal[] {
  const firmante = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("External"),
    Address.fromString(verificador).toScVal(),
    xdr.ScVal.scvBytes(datosDeLlave(clave, credencial)),
  ]);
  return [xdr.ScVal.scvVec([firmante]), xdr.ScVal.scvMap([])];
}

export type DatosCreacion = {
  desplegador: string;
  wasmHash: string;
  verificador: string;
  clave: Uint8Array;
  credencial: Uint8Array;
};

/** La operación `createContractV2` que crea la cuenta. */
export function operacionCrearCuenta(d: DatosCreacion): xdr.Operation {
  if (!/^[0-9a-f]{64}$/i.test(d.wasmHash)) throw new Error("ACCOUNT_WASM_HASH no es un hash válido.");
  return Operation.createCustomContract({
    address: Address.fromString(d.desplegador),
    wasmHash: Buffer.from(d.wasmHash, "hex"),
    salt: salDeCredencial(d.credencial),
    constructorArgs: argumentosDeCuenta(d.verificador, d.clave, d.credencial),
  });
}

/**
 * Firma DER de la passkey → 64 bytes r ‖ s con S bajo, como la exige la red.
 * Rechaza firmas mal formadas en lugar de adivinar.
 */
export function firmaCompacta(der: Uint8Array): Buffer {
  const mal = (por: string) => new Error(`Firma de la passkey mal formada: ${por}.`);
  if (der.length < 8 || der[0] !== 0x30) throw mal("no es DER");
  if (der[1] !== der.length - 2) throw mal("largo incorrecto");
  if (der[2] !== 0x02) throw mal("falta r");
  const largoR = der[3];
  if (largoR < 1 || largoR > 33 || 4 + largoR + 2 > der.length) throw mal("r fuera de rango");
  const r = der.subarray(4, 4 + largoR);
  const iS = 4 + largoR;
  if (der[iS] !== 0x02) throw mal("falta s");
  const largoS = der[iS + 1];
  if (largoS < 1 || largoS > 33 || iS + 2 + largoS !== der.length) throw mal("s fuera de rango");
  const s = der.subarray(iS + 2);

  const nr = BigInt("0x" + Buffer.from(r).toString("hex"));
  let ns = BigInt("0x" + Buffer.from(s).toString("hex"));
  if (nr < 1n || nr >= ORDEN_P256 || ns < 1n || ns >= ORDEN_P256) throw mal("fuera de la curva");
  if (ns > ORDEN_P256 / 2n) ns = ORDEN_P256 - ns;
  const a32 = (n: bigint) => Buffer.from(n.toString(16).padStart(64, "0"), "hex");
  return Buffer.concat([a32(nr), a32(ns)]);
}
