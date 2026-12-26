// Invitar a alguien a mi familia por su @usuario. Solo el dueño.
import { ErrorApi, exigirClienteActivo, manejar } from "@/lib/comun/api";
import { invitarAFamilia } from "@/lib/modulos/familia/aplicacion/familia";
import { limitarAuth } from "@/lib/seguridad/limite";
import { invitarFamiliaSchema } from "@/lib/seguridad/validation";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

export const POST = manejar(async (req: Request) => {
  const user = await exigirClienteActivo();
  const limite = await limitarAuth(req, "familia", user.email);
  if (limite) return limite;
  const parsed = invitarFamiliaSchema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  return Response.json(await invitarAFamilia(user, parsed.data.handle), { status: 201 });
});
