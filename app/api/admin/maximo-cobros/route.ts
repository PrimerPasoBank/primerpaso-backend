// Cuántos cobros abiertos puede tener una persona a la vez. Solo el admin.
//  GET → { maximo }   PUT { maximo } → { maximo }, auditado con el valor anterior.
import { ErrorApi, exigirUsuario, manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";
import { cambiarMaximoCobros, cambioDeMaximo, maximoCobrosAbiertos } from "@/lib/modulos/cobros/aplicacion/maximo-admin";

export const GET = manejar(async () => {
  await exigirUsuario(["admin"]);
  return Response.json({ maximo: await maximoCobrosAbiertos() });
});

export const PUT = manejar(async (req: Request) => {
  const admin = await exigirUsuario(["admin"]);
  const parsed = cambioDeMaximo.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  return Response.json({ maximo: await cambiarMaximoCobros(admin.id, parsed.data.maximo) });
});
