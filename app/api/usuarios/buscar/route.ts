// Busca a quién enviar por @usuario exacto. Solo devuelve lo que hace falta para
// reconocer a la persona: ni correo, ni teléfono, ni dirección.
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { validarHandle } from "@/lib/cuenta/usuario";
import { buscarPorHandle } from "@/lib/pagos/repositorio";
import { limitarAuth } from "@/lib/seguridad/limite";

export const GET = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const limite = await limitarAuth(req, "buscar", user.email);
  if (limite) return limite;
  const v = validarHandle(new URL(req.url).searchParams.get("handle") ?? "");
  const persona = v.ok ? await buscarPorHandle(v.handle) : null;
  if (!persona) throw new ErrorApi("No encontramos ese usuario. Revisa que esté bien escrito", 404);
  return Response.json({ usuario: { handle: persona.handle, nombre: persona.nombre, esTuyo: persona.id === user.id } });
});
