// Rechaza un pedido de dinero que me hicieron, con un motivo opcional que ve
// quien pidió ({ motivo?: string }, hasta 140 caracteres). Para pagarlo se usa
// /api/cobros/[codigo]/preparar, como cualquier cobro.
import { z } from "zod";
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";
import { rechazarPedido } from "@/lib/modulos/familia/aplicacion/pedidos";
import { MAXIMO_MOTIVO } from "@/lib/modulos/familia/dominio/familia";

const cuerpo = z.object({
  motivo: z.string().max(MAXIMO_MOTIVO, `El motivo puede tener hasta ${MAXIMO_MOTIVO} caracteres`).optional(),
});

export const POST = manejar(async (req: Request, { params }: { params: Promise<{ codigo: string }> }) => {
  const user = await exigirCliente();
  const d = cuerpo.safeParse(await leerJson(req));
  if (!d.success) throw new ErrorApi(mensajeDeValidacion(d.error));
  await rechazarPedido(user, (await params).codigo, d.data.motivo);
  return Response.json({ ok: true });
});
