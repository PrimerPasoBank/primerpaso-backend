// Un miembro de mi familia. Solo el dueño:
//  DELETE → lo quita (o cancela su invitación).
//  PUT { limite: "50" | null } → cuánto puede pedir al mes; null lo quita.
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";
import { ponerLimite, quitarDeFamilia } from "@/lib/modulos/familia/aplicacion/familia";
import { idValido } from "@/lib/modulos/familia/aplicacion/ids";
import { limiteMiembroSchema } from "@/lib/seguridad/validation";

type Params = { params: Promise<{ perfilId: string }> };
const NO_ESTA = "Esa persona no está en tu familia";

export const DELETE = manejar(async (_req: Request, { params }: Params) => {
  const user = await exigirCliente();
  return Response.json(await quitarDeFamilia(user, idValido((await params).perfilId, NO_ESTA)));
});

export const PUT = manejar(async (req: Request, { params }: Params) => {
  const user = await exigirCliente();
  const id = idValido((await params).perfilId, NO_ESTA);
  const parsed = limiteMiembroSchema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  return Response.json(await ponerLimite(user, id, parsed.data.limite));
});
