// Recibo de un envío para la pantalla de "Enviaste" y para compartir. Lo ve
// quien envió y, si se confirmó, quien recibió; a cualquier otro se le
// responde 404, igual que si no existiera.
import { z } from "zod";
import { ErrorApi, exigirCliente, linkTx, manejar } from "@/lib/comun/api";
import { envioPorId, perfilDe } from "@/lib/pagos/repositorio";
import { armarRecibo, rolEn } from "@/lib/pagos/recibo";

const NO_ESTA = "Este recibo no existe o no es tuyo";

export const GET = manejar(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await exigirCliente();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw new ErrorApi(NO_ESTA, 404);
  const e = await envioPorId(id.data);
  const rol = e && rolEn(e, user.id);
  if (!e || !rol) throw new ErrorApi(NO_ESTA, 404);
  const [de, para] = await Promise.all([perfilDe(e.sender_id), perfilDe(e.recipient_id)]);
  const recibo = armarRecibo(e, rol, de, para);
  return Response.json(
    { recibo: { ...recibo, link: recibo.hash ? linkTx(recibo.hash) : undefined } },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
