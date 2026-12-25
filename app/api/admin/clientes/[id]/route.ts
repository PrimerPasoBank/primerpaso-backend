// Detalle de un cliente para atenderlo. Cada consulta queda en la auditoría.
import { z } from "zod";
import { ErrorApi, exigirUsuario, manejar } from "@/lib/comun/api";
import { detalleCliente } from "@/lib/modulos/admin/aplicacion/clientes";

export const GET = manejar(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const staff = await exigirUsuario(["operator", "admin"]);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw new ErrorApi("Cliente no encontrado", 404);
  return Response.json({ cliente: await detalleCliente(staff, id.data) });
});
