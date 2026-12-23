// Envía a la red un pago ya firmado. Se puede repetir sin pagar dos veces.
import { z } from "zod";
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { enviar } from "@/lib/pagos/transferencias";

const schema = z.object({ id: z.uuid(), signedXdr: z.string().min(1).max(10_000) });

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) throw new ErrorApi("Falta la confirmación del envío");
  return Response.json(await enviar(user, parsed.data));
});
