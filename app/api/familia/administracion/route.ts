// El dueño le pasa la administración de la familia a otro miembro activo
// ({ perfilId }). Después puede salir, si quiere.
import { exigirCliente, manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";
import { pasarAdministracion } from "@/lib/modulos/familia/aplicacion/familia";
import { idValido } from "@/lib/modulos/familia/aplicacion/ids";

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const { perfilId } = (await leerJson(req)) as { perfilId?: unknown };
  const id = idValido(typeof perfilId === "string" ? perfilId : "", "Esa persona no está en tu familia");
  return Response.json(await pasarAdministracion(user, id));
});
