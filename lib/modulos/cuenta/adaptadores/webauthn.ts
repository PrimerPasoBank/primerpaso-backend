// Registro de la passkey (WebAuthn) del lado del servidor.
import "server-only";
import { generateRegistrationOptions, verifyRegistrationResponse, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { convertCOSEtoPKCS } from "@simplewebauthn/server/helpers";
import { configCuenta } from "../config";
import { esClaveP256 } from "../dominio/llave";

/** ES256 (P-256): es la única curva que verifica la cuenta. */
const ES256 = -7;

export async function opcionesDeRegistro(usuario: { id: string; handle: string | null; fullName: string | null }) {
  const cfg = configCuenta();
  return generateRegistrationOptions({
    rpName: cfg.rpNombre,
    rpID: cfg.rpId,
    userID: new TextEncoder().encode(usuario.id),
    userName: usuario.handle ? `@${usuario.handle}` : usuario.id,
    userDisplayName: usuario.fullName ?? usuario.handle ?? "",
    attestationType: "none",
    supportedAlgorithmIDs: [ES256],
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
}

/** Verifica el registro y devuelve la credencial y su clave P-256 sin comprimir. */
export async function verificarRegistro(respuesta: RegistrationResponseJSON, desafio: string) {
  const cfg = configCuenta();
  const r = await verifyRegistrationResponse({
    response: respuesta,
    expectedChallenge: desafio,
    expectedOrigin: cfg.origenes,
    expectedRPID: cfg.rpId,
    requireUserVerification: true,
    supportedAlgorithmIDs: [ES256],
  });
  if (!r.verified) throw new Error("La passkey no se pudo verificar.");
  const clave = Buffer.from(convertCOSEtoPKCS(r.registrationInfo.credential.publicKey));
  if (!esClaveP256(clave)) throw new Error("La passkey no usa una clave P-256.");
  return { credencialId: r.registrationInfo.credential.id, clave };
}
