// Mi familia: verla con sus miembros y las invitaciones recibidas (GET) y crearla (POST).
import { ErrorApi, exigirCliente, exigirClienteActivo, manejar } from "@/lib/comun/api";
import { crearFamilia, verFamilia } from "@/lib/modulos/familia/aplicacion/familia";
import { limitarAuth } from "@/lib/seguridad/limite";
import { familiaSchema } from "@/lib/seguridad/validation";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

export const GET = manejar(async () => {
  const user = await exigirCliente();
  return Response.json(await verFamilia(user));
});

export const POST = manejar(async (req: Request) => {
  const user = await exigirClienteActivo();
  const limite = await limitarAuth(req, "familia", user.email);
  if (limite) return limite;
  const parsed = familiaSchema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  return Response.json(await crearFamilia(user, parsed.data.nombre), { status: 201 });
});
