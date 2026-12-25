// Salir de mi familia. Si era el dueño, pasa a serlo quien entró primero.
import { exigirCliente, manejar } from "@/lib/comun/api";
import { salirDeFamilia } from "@/lib/modulos/familia/aplicacion/familia";

export const POST = manejar(async () => {
  const user = await exigirCliente();
  return Response.json(await salirDeFamilia(user));
});
