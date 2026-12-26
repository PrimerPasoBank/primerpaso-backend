// Envía a la red un pago ya firmado. Se puede repetir sin pagar dos veces.
//   Cuenta clásica: { id, signedXdr } con la transacción firmada.
//   Cuenta con passkey: { id, asercion } con lo que devolvió la passkey.
import { z } from "zod";
import { ErrorApi, exigirClienteActivo, manejar } from "@/lib/comun/api";
import { enviar, enviarConPasskey } from "@/lib/pagos/transferencias";
import { leerJson } from "@/lib/comun/cuerpo";

const b64url = z.string().regex(/^[A-Za-z0-9_-]+$/).max(10_000);
const schema = z.union([
  z.object({ id: z.uuid(), signedXdr: z.string().min(1).max(10_000) }),
  z.object({
    id: z.uuid(),
    asercion: z.object({ authenticatorData: b64url, clientDataJSON: b64url, signature: b64url }),
  }),
]);

export const POST = manejar(async (req: Request) => {
  const user = await exigirClienteActivo();
  const parsed = schema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi("Falta la confirmación del envío");
  const d = parsed.data;
  if ("signedXdr" in d) return Response.json(await enviar(user, d));
  const a = d.asercion;
  return Response.json(
    await enviarConPasskey(user, d.id, {
      authenticatorData: Buffer.from(a.authenticatorData, "base64url"),
      clientDataJSON: Buffer.from(a.clientDataJSON, "base64url"),
      signature: Buffer.from(a.signature, "base64url"),
    }),
  );
});
