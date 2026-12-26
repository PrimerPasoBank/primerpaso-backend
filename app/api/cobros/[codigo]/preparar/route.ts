// Prepara el envío que paga un cobro. Se confirma igual que cualquier envío,
// con POST /api/pagos/enviar; al confirmarse, el cobro queda pagado.
import { ErrorApi, exigirClienteActivo, manejar } from "@/lib/comun/api";
import { prepararPagoDeCobro } from "@/lib/modulos/cobros/aplicacion/cobros";
import { limitarAuth } from "@/lib/seguridad/limite";
import { pagoCobroSchema } from "@/lib/seguridad/validation";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

export const POST = manejar(async (req: Request, { params }: { params: Promise<{ codigo: string }> }) => {
  const user = await exigirClienteActivo();
  // Cada preparación consulta la red y guarda un envío: comparte el límite de los envíos.
  const limite = await limitarAuth(req, "pagos", user.email);
  if (limite) return limite;
  const parsed = pagoCobroSchema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  const { monto, clave } = parsed.data;
  return Response.json(await prepararPagoDeCobro(user, (await params).codigo, { stroops: monto, clave }));
});
