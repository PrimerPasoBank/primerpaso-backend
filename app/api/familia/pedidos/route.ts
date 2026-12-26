// Pedidos de dinero en la familia: los recibidos y los hechos (GET) y pedir (POST).
import { ErrorApi, exigirCliente, exigirClienteActivo, manejar } from "@/lib/comun/api";
import { misPedidos, pedirDinero } from "@/lib/modulos/familia/aplicacion/pedidos";
import { limitarAuth } from "@/lib/seguridad/limite";
import { pedidoSchema } from "@/lib/seguridad/validation";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

export const GET = manejar(async () => {
  const user = await exigirCliente();
  return Response.json(await misPedidos(user));
});

export const POST = manejar(async (req: Request) => {
  const user = await exigirClienteActivo();
  const limite = await limitarAuth(req, "pedidos", user.email);
  if (limite) return limite;
  const parsed = pedidoSchema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  const { handle, monto, concepto, dias } = parsed.data;
  return Response.json({ pedido: await pedirDinero(user, { handle, stroops: monto, concepto, dias }) }, { status: 201 });
});
