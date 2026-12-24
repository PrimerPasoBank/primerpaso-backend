// Opciones para crear la passkey de la cuenta de dinero (WebAuthn). La web y
// la app las pasan tal cual a navigator.credentials.create o al paquete nativo.
import { exigirCliente, manejar } from "@/lib/comun/api";
import { opcionesParaCrear } from "@/lib/modulos/cuenta/aplicacion/crear-cuenta";
import { limitarAuth } from "@/lib/seguridad/limite";

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const limite = await limitarAuth(req, "passkey", user.email);
  if (limite) return limite;
  return Response.json(await opcionesParaCrear(user), { headers: { "Cache-Control": "no-store" } });
});
