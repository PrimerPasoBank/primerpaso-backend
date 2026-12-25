// Estado de la operación: salud del lector de la red y envíos sin resolver.
import { exigirUsuario, manejar } from "@/lib/comun/api";
import { estadoOperacion } from "@/lib/modulos/admin/aplicacion/operacion";

export const GET = manejar(async () => {
  await exigirUsuario(["operator", "admin"]);
  return Response.json(await estadoOperacion());
});
