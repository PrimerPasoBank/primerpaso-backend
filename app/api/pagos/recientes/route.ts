// Personas a las que ya les enviaste: la primera opción en Enviar, como en
// cualquier app de pagos. Solo @usuario y nombre, nada más.
import { exigirCliente, manejar } from "@/lib/comun/api";
import { recientesDe } from "@/lib/pagos/repositorio";

export const GET = manejar(async () => {
  const user = await exigirCliente();
  const personas = await recientesDe(user.id, 8);
  return Response.json({ personas }, { headers: { "Cache-Control": "private, no-store" } });
});
