// Firmar con la passkey un envío de la cuenta (stellar-accounts v0.8, esquema
// de resumen "preimage-v1"). Reglas puras, sin red.
//
//   carga   = sha256(preimagen de la autorización con su vencimiento)
//   resumen = sha256(AuthDigestPreimage { account, context_rule_ids, signature_payload })
//
// El resumen es el desafío que firma la passkey. La firma vuelve como
// AuthPayload { context_rule_ids, signers: { firmante: WebAuthnSigData } }.
import { Address, buildAuthorizationEntryPreimage, hash, xdr } from "@stellar/stellar-sdk";
import { datosDeLlave, firmaCompacta } from "./llave";

/** La regla por defecto que crea el constructor de la cuenta. */
export const REGLA_POR_DEFECTO = 0;

const llamadas = (i: xdr.SorobanAuthorizedInvocation): number => 1 + i.subInvocations.reduce((n, s) => n + llamadas(s), 0);

/**
 * La cuenta exige una regla por cada llamada que se autoriza: la principal y
 * las anidadas (depositar o pagar incluyen además la transferencia de USDC).
 */
export function reglasDe(a: xdr.SorobanAuthorizationEntry): number[] {
  return Array<number>(llamadas(a.rootInvocation)).fill(REGLA_POR_DEFECTO);
}

const simbolo = (s: string) => xdr.ScVal.scvSymbol(s);
const entrada = (clave: string, val: xdr.ScVal) => new xdr.ScMapEntry({ key: simbolo(clave), val });
const reglas = (ids: number[]) => xdr.ScVal.scvVec(ids.map((id) => xdr.ScVal.scvU32(id)));

export function base64url(b: Uint8Array): string {
  return Buffer.from(b).toString("base64url");
}

/** Las credenciales de dirección de una autorización, sea cual sea su versión. */
export function credencialesDe(a: xdr.SorobanAuthorizationEntry): xdr.SorobanAddressCredentials {
  const c = a.credentials;
  switch (c.type) {
    case "sorobanCredentialsAddress":
      return c.address;
    case "sorobanCredentialsAddressV2":
      return c.addressV2;
    case "sorobanCredentialsAddressWithDelegates":
      return c.addressWithDelegates.addressCredentials;
  }
  throw new Error("La autorización no es de una dirección.");
}

/** Quién autoriza (la cuenta C…). */
export function cuentaDe(a: xdr.SorobanAuthorizationEntry): string {
  return Address.fromScAddress(credencialesDe(a).address).toString();
}

/** Copia la autorización con otro vencimiento y, si se da, otra firma. */
export function conCredenciales(
  a: xdr.SorobanAuthorizationEntry,
  cambios: { vence: number; firma?: xdr.ScVal },
): xdr.SorobanAuthorizationEntry {
  const actual = credencialesDe(a);
  const nuevas = new xdr.SorobanAddressCredentials({
    address: actual.address,
    nonce: actual.nonce,
    signatureExpirationLedger: cambios.vence,
    signature: cambios.firma ?? actual.signature,
  });
  const c = a.credentials;
  const credentials =
    c.type === "sorobanCredentialsAddress"
      ? xdr.SorobanCredentials.sorobanCredentialsAddress(nuevas)
      : c.type === "sorobanCredentialsAddressV2"
        ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(nuevas)
        : c.type === "sorobanCredentialsAddressWithDelegates"
          ? xdr.SorobanCredentials.sorobanCredentialsAddressWithDelegates(
              new xdr.SorobanAddressCredentialsWithDelegates({ addressCredentials: nuevas, delegates: c.addressWithDelegates.delegates }),
            )
          : null;
  if (!credentials) throw new Error("La autorización no es de una dirección.");
  return new xdr.SorobanAuthorizationEntry({ credentials, rootInvocation: a.rootInvocation });
}

/** El desafío que firma la passkey para esta autorización. */
export function resumenParaFirmar(
  a: xdr.SorobanAuthorizationEntry,
  vence: number,
  red: string,
  ids: number[] = reglasDe(a),
): Buffer {
  if (!Number.isInteger(vence) || vence <= 0 || vence > 0xffffffff) throw new Error("Vencimiento de la firma inválido.");
  const carga = hash(Buffer.from(buildAuthorizationEntryPreimage(a, vence, red).toXDR()));
  const preimagen = xdr.ScVal.scvMap([
    entrada("account", Address.fromString(cuentaDe(a)).toScVal()),
    entrada("context_rule_ids", reglas(ids)),
    entrada("signature_payload", xdr.ScVal.scvBytes(Buffer.from(carga))),
  ]);
  return Buffer.from(hash(Buffer.from(preimagen.toXDR())));
}

export type Asercion = {
  /** Tal como los entrega el navegador o el teléfono. */
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  /** Firma DER. */
  signature: Uint8Array;
};

/** La autorización ya firmada por la passkey, lista para enviar. */
export function autorizacionFirmada(
  a: xdr.SorobanAuthorizationEntry,
  vence: number,
  llave: { verificador: string; clave: Uint8Array; credencial: Uint8Array },
  asercion: Asercion,
  ids: number[] = reglasDe(a),
): xdr.SorobanAuthorizationEntry {
  const datos = xdr.ScVal.scvMap([
    entrada("authenticator_data", xdr.ScVal.scvBytes(Buffer.from(asercion.authenticatorData))),
    entrada("client_data", xdr.ScVal.scvBytes(Buffer.from(asercion.clientDataJSON))),
    entrada("signature", xdr.ScVal.scvBytes(firmaCompacta(asercion.signature))),
  ]);
  const firmante = xdr.ScVal.scvVec([
    simbolo("External"),
    Address.fromString(llave.verificador).toScVal(),
    xdr.ScVal.scvBytes(datosDeLlave(llave.clave, llave.credencial)),
  ]);
  const carga = xdr.ScVal.scvMap([
    entrada("context_rule_ids", reglas(ids)),
    entrada("signers", xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: firmante, val: xdr.ScVal.scvBytes(Buffer.from(datos.toXDR())) })])),
  ]);
  return conCredenciales(a, { vence, firma: carga });
}
