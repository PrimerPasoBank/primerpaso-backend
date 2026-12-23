// Estado de un envío propio. Si sigue pendiente, pregunta a la red.
import { z } from "zod";
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { consultarEnvio } from "@/lib/pagos/transferencias";

export const GET = manejar(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await exigirCliente();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw new ErrorApi("Envío no encontrado", 404);
  return Response.json(await consultarEnvio(user, id.data));
});
