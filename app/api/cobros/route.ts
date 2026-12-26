// Cobros propios: listar (GET) y crear uno nuevo (POST).
import { ErrorApi, exigirCliente, exigirClienteActivo, manejar } from "@/lib/comun/api";
import { crearCobro, misCobros } from "@/lib/modulos/cobros/aplicacion/cobros";
import { limitarAuth } from "@/lib/seguridad/limite";
import { cobroSchema } from "@/lib/seguridad/validation";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

export const GET = manejar(async () => {
  const user = await exigirCliente();
  return Response.json({ cobros: await misCobros(user) });
});

export const POST = manejar(async (req: Request) => {
  const user = await exigirClienteActivo();
  const limite = await limitarAuth(req, "cobros", user.email);
  if (limite) return limite;
  const parsed = cobroSchema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  const { monto, concepto, dias } = parsed.data;
  return Response.json({ cobro: await crearCobro(user, { stroops: monto, concepto, dias }) }, { status: 201 });
});
