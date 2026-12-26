// Prepara un envío de USDC para que lo firme quien envía.
import { ErrorApi, exigirClienteActivo, manejar } from "@/lib/comun/api";
import { prepararEnvio } from "@/lib/pagos/transferencias";
import { limitarAuth } from "@/lib/seguridad/limite";
import { envioSchema } from "@/lib/seguridad/validation";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

export const POST = manejar(async (req: Request) => {
  const user = await exigirClienteActivo();
  // Cada preparación consulta la red y guarda un envío: no se puede repetir sin límite.
  const limite = await limitarAuth(req, "pagos", user.email);
  if (limite) return limite;
  const parsed = envioSchema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  const { handle, monto, nota, clave } = parsed.data;
  return Response.json(await prepararEnvio(user, { handle, stroops: monto, nota: nota || null, clave }));
});
