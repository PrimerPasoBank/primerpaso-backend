// Detalle de un movimiento propio. Uno ajeno, o un id raro, responde 404
// igual que uno que no existe: no se revela qué ids hay.
import { z } from "zod";
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { detalleDeMovimiento, NO_ESTA } from "@/lib/pagos/detalle-movimiento";

const idSchema = z.string().regex(/^\d{19}-\d{10}$/);

export const GET = manejar(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await exigirCliente();
  const id = idSchema.safeParse((await params).id);
  if (!id.success) throw new ErrorApi(NO_ESTA, 404);
  const movimiento = await detalleDeMovimiento(user.id, id.data);
  return Response.json({ movimiento }, { headers: { "Cache-Control": "private, no-store" } });
});
