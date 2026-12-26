// Crea la cuenta de dinero con la passkey recién creada. Recibe la respuesta
// de WebAuthn tal como la entrega el navegador o el teléfono.
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { z } from "zod";
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { crearCuenta } from "@/lib/modulos/cuenta/aplicacion/crear-cuenta";
import { limitador } from "@/lib/seguridad/limitador";
import { MENSAJE_LIMITE } from "@/lib/seguridad/limite";
import { ipDe } from "@/lib/seguridad/peticion";
import { leerJson } from "@/lib/comun/cuerpo";

const b64url = z.string().regex(/^[A-Za-z0-9_-]+$/).max(20_000);
const registroSchema = z.object({
  id: b64url,
  rawId: b64url,
  type: z.literal("public-key"),
  response: z.object({
    clientDataJSON: b64url,
    attestationObject: b64url,
    transports: z.array(z.string().max(20)).max(10).optional(),
    publicKey: b64url.optional(),
    publicKeyAlgorithm: z.number().optional(),
    authenticatorData: b64url.optional(),
  }),
  authenticatorAttachment: z.string().max(30).optional(),
  clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
});

/** Crear una cuenta cuesta una comisión en la red: pocas por día y por IP. */
const CREACIONES_POR_DIA = 3;

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const parsed = registroSchema.safeParse(await leerJson(req, null));
  if (!parsed.success) throw new ErrorApi("La respuesta de la passkey no es válida");
  if (!(await limitador().sumar(`cuenta-crear:ip:${ipDe(req)}`, CREACIONES_POR_DIA, 24 * 60 * 60))) {
    return Response.json({ error: MENSAJE_LIMITE }, { status: 429 });
  }
  const { direccion } = await crearCuenta(user, parsed.data as RegistrationResponseJSON);
  return Response.json({ direccion }, { status: 201 });
});
