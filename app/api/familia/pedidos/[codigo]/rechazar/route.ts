// Rechaza un pedido de dinero que me hicieron. Para pagarlo se usa
// /api/cobros/[codigo]/preparar, como cualquier cobro.
import { exigirCliente, manejar } from "@/lib/comun/api";
import { rechazarPedido } from "@/lib/modulos/familia/aplicacion/pedidos";

export const POST = manejar(async (_req: Request, { params }: { params: Promise<{ codigo: string }> }) => {
  const user = await exigirCliente();
  await rechazarPedido(user, (await params).codigo);
  return Response.json({ ok: true });
});
