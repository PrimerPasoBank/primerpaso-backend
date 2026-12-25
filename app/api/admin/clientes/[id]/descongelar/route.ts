// Descongela la cuenta de un cliente. Solo un admin: quien congela no es
// quien decide sola que el reclamo se resolvió.
import { z } from "zod";
import { ErrorApi, exigirUsuario, manejar } from "@/lib/comun/api";
import { descongelarCliente } from "@/lib/modulos/admin/aplicacion/clientes";

export const POST = manejar(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const staff = await exigirUsuario(["admin"]);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw new ErrorApi("Cliente no encontrado", 404);
  await descongelarCliente(staff, id.data);
  return Response.json({ ok: true });
});
