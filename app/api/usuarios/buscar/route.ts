// A quién enviar. Solo devuelve lo que hace falta para reconocer a la persona:
// ni correo, ni teléfono, ni dirección.
//   ?handle=ana_rojas → la persona con ese @usuario exacto (404 si no existe).
//   ?prefijo=an       → hasta 5 sugerencias mientras se escribe, sin la propia cuenta.
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { normalizarHandle, validarHandle } from "@/lib/cuenta/usuario";
import { buscarPorHandle, sugerirUsuarios } from "@/lib/pagos/repositorio";
import { limitarAuth } from "@/lib/seguridad/limite";

const PREFIJO = /^[a-z0-9_]{2,20}$/;

export const GET = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const q = new URL(req.url).searchParams;

  if (q.has("prefijo")) {
    // Se llama al escribir (con pausa en la web): tope mayor que una búsqueda exacta.
    const limite = await limitarAuth(req, "sugerir", user.email, 60);
    if (limite) return limite;
    const prefijo = normalizarHandle(q.get("prefijo") ?? "");
    const sugerencias = PREFIJO.test(prefijo) ? await sugerirUsuarios(prefijo, user.id, 5) : [];
    return Response.json({ sugerencias }, { headers: { "Cache-Control": "private, max-age=30" } });
  }

  const limite = await limitarAuth(req, "buscar", user.email);
  if (limite) return limite;
  const v = validarHandle(q.get("handle") ?? "");
  const persona = v.ok ? await buscarPorHandle(v.handle) : null;
  if (!persona) throw new ErrorApi("No encontramos ese usuario. Revisa que esté bien escrito", 404);
  return Response.json({ usuario: { handle: persona.handle, nombre: persona.nombre, esTuyo: persona.id === user.id } });
});
