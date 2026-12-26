// Congela la cuenta de un cliente: no puede sacar dinero ni tomar deuda nueva.
// Lo puede hacer operación ante un reclamo; descongelar es solo de un admin.
import { z } from "zod";
import { ErrorApi, exigirUsuario, manejar } from "@/lib/comun/api";
import { congelarCliente } from "@/lib/modulos/admin/aplicacion/clientes";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

const schema = z.object({
  motivo: z.string({ error: "Escribe el motivo" }).trim().min(3, "Escribe el motivo").max(300, "El motivo puede tener hasta 300 caracteres"),
});

export const POST = manejar(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const staff = await exigirUsuario(["operator", "admin"]);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw new ErrorApi("Cliente no encontrado", 404);
  const body = schema.safeParse(await leerJson(req));
  if (!body.success) throw new ErrorApi(mensajeDeValidacion(body.error));
  await congelarCliente(staff, id.data, body.data.motivo);
  return Response.json({ ok: true });
});
