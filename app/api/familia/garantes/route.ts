// Familiares que pueden ser garantes de mi próxima solicitud de crédito.
import { exigirCliente, manejar } from "@/lib/comun/api";
import { garantesPosibles } from "@/lib/modulos/credito/aplicacion/garante";

export const GET = manejar(async () => {
  const user = await exigirCliente();
  return Response.json({ garantes: await garantesPosibles(user) });
});
