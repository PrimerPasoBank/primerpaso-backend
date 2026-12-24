// Desafíos de WebAuthn: qué se acepta de lo que devuelve la passkey.
export const VENCE_DESAFIO_MS = 5 * 60 * 1000;

export type Proposito = "crear_cuenta" | "firmar_envio" | "agregar_llave";

type ClientData = { type?: unknown; challenge?: unknown; origin?: unknown };

/** El desafío que trae clientDataJSON (base64url), sin confiar en nada más. */
export function desafioDeClientData(clientDataJSON: string): string {
  let datos: ClientData;
  try {
    datos = JSON.parse(Buffer.from(clientDataJSON, "base64url").toString("utf8"));
  } catch {
    throw new Error("La respuesta de la passkey no se puede leer.");
  }
  if (typeof datos.challenge !== "string" || !/^[A-Za-z0-9_-]{16,}$/.test(datos.challenge)) {
    throw new Error("La respuesta de la passkey no trae un desafío válido.");
  }
  return datos.challenge;
}

/**
 * Revisa que la firma sea de este desafío, del tipo esperado y desde un
 * origen permitido. La firma misma la comprueba el verificador de la cuenta.
 */
export function revisarClientData(
  clientDataJSON: Uint8Array,
  esperado: { desafio: string; tipo: "webauthn.get" | "webauthn.create"; origenes: string[] },
): void {
  let datos: ClientData;
  try {
    datos = JSON.parse(Buffer.from(clientDataJSON).toString("utf8"));
  } catch {
    throw new Error("La respuesta de la passkey no se puede leer.");
  }
  if (datos.type !== esperado.tipo) throw new Error("La passkey respondió otra operación.");
  if (datos.challenge !== esperado.desafio) throw new Error("La firma no corresponde a este envío.");
  if (typeof datos.origin !== "string" || !esperado.origenes.includes(datos.origin)) {
    throw new Error("La passkey se usó desde un sitio no permitido.");
  }
}
