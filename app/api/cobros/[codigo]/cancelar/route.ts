// Cancela un cobro propio que sigue abierto.
import { exigirCliente, manejar } from "@/lib/comun/api";
import { cancelarCobro } from "@/lib/modulos/cobros/aplicacion/cobros";

export const POST = manejar(async (_req: Request, { params }: { params: Promise<{ codigo: string }> }) => {
  const user = await exigirCliente();
  await cancelarCobro(user, (await params).codigo);
  return Response.json({ ok: true });
});
