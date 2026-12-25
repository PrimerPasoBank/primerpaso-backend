// Rechaza una invitación a una familia.
import { exigirCliente, manejar } from "@/lib/comun/api";
import { rechazarInvitacion } from "@/lib/modulos/familia/aplicacion/familia";
import { idValido } from "@/lib/modulos/familia/aplicacion/ids";

export const POST = manejar(async (_req: Request, { params }: { params: Promise<{ familiaId: string }> }) => {
  const user = await exigirCliente();
  return Response.json(await rechazarInvitacion(user, idValido((await params).familiaId, "Esta invitación ya no existe")));
});
