// Elige el @usuario con el que se envía y recibe dinero. Una sola vez: si se
// pudiera cambiar, otra persona podría tomar el anterior y cobrar en su lugar.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { auditar, ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { limitarAuth } from "@/lib/seguridad/limite";
import { usuarioSchema } from "@/lib/seguridad/validation";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const limite = await limitarAuth(req, "handle", user.email);
  if (limite) return limite;
  if (user.handle) throw new ErrorApi("Ya elegiste tu usuario", 409);

  const parsed = usuarioSchema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  const { handle, fullName } = parsed.data;
  // Quien envía dinero ve este nombre antes de confirmar.
  const nombre = user.fullName?.trim() || fullName;
  if (!nombre) throw new ErrorApi("Escribe tu nombre completo");

  const { data, error } = await supabaseAdmin()
    .from("profiles")
    .update({ handle, full_name: nombre })
    .eq("id", user.id)
    .is("handle", null)
    .select("id");
  if (error?.code === "23505") throw new ErrorApi("Ese usuario ya está en uso. Prueba con otro", 409);
  if (error) throw new ErrorApi("No se pudo guardar tu usuario. Intenta de nuevo", 503);
  if (!data.length) throw new ErrorApi("Ya elegiste tu usuario", 409);
  await auditar(user.id, "handle_chosen", "profile", user.id, { handle });
  return Response.json({ ok: true, handle });
});
