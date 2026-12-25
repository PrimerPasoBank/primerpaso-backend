// Buscador de clientes para el equipo: ?q= con un @usuario, un correo, un id,
// una cuenta o parte del nombre.
import { exigirUsuario, manejar } from "@/lib/comun/api";
import { buscarClientes } from "@/lib/modulos/admin/aplicacion/clientes";

export const GET = manejar(async (req: Request) => {
  await exigirUsuario(["operator", "admin"]);
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return Response.json({ clientes: await buscarClientes(q.slice(0, 120)) });
});
