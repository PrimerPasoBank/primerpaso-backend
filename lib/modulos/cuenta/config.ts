// Configuración de las cuentas con passkey. Todo es del servidor: la web y la
// app solo hacen la ceremonia de la passkey.
import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";
import { NETWORK_PASSPHRASE } from "@/lib/cadena/stellar";

/**
 * Contratos publicados por OpenZeppelin (stellar-accounts v0.8.0), los mismos
 * en testnet y mainnet. Se pueden reemplazar por variables de entorno.
 */
const WASM_CUENTA_V08 = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
const VERIFICADOR_WEBAUTHN = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";

type Entorno = Record<string, string | undefined>;

export type ConfigCuenta = {
  wasmHash: string;
  verificador: string;
  rpId: string;
  rpNombre: string;
  origenes: string[];
};

export function configCuenta(env: Entorno = process.env): ConfigCuenta {
  const wasmHash = (env.ACCOUNT_WASM_HASH || WASM_CUENTA_V08).toLowerCase();
  const verificador = env.WEBAUTHN_VERIFIER || VERIFICADOR_WEBAUTHN;
  if (!/^[0-9a-f]{64}$/.test(wasmHash)) throw new Error("ACCOUNT_WASM_HASH no es un hash válido.");
  if (!StrKey.isValidContract(verificador)) throw new Error("WEBAUTHN_VERIFIER no es un contrato válido.");

  const frontend = env.FRONTEND_URL || "http://localhost:3000";
  const rpId = env.PASSKEY_RP_ID || new URL(frontend).hostname;
  const origenes = (env.PASSKEY_ORIGINS || frontend)
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return { wasmHash, verificador, rpId, rpNombre: "PrimerPaso", origenes };
}

/**
 * Quién crea las cuentas: la dirección del desplegador forma parte de cada
 * dirección C…, así que no debe cambiar. En testnet, si falta, se usa la del
 * operador.
 */
export function desplegador(env: Entorno = process.env): Keypair {
  const s = env.ACCOUNT_DEPLOYER_SECRET || (NETWORK_PASSPHRASE === Networks.TESTNET ? env.OPERATOR_SECRET_KEY : "");
  if (!s) throw new Error("Falta ACCOUNT_DEPLOYER_SECRET en el servidor.");
  return Keypair.fromSecret(s);
}
