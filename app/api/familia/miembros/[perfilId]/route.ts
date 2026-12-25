// Quita a alguien de mi familia o cancela su invitación. Solo el dueño.
import { exigirCliente, manejar } from "@/lib/comun/api";
import { quitarDeFamilia } from "@/lib/modulos/familia/aplicacion/familia";
import { idValido } from "@/lib/modulos/familia/aplicacion/ids";

export const DELETE = manejar(async (_req: Request, { params }: { params: Promise<{ perfilId: string }> }) => {
  const user = await exigirCliente();
  return Response.json(await quitarDeFamilia(user, idValido((await params).perfilId, "Esa persona no está en tu familia")));
});
