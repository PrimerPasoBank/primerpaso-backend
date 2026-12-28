// Límite de envío por persona en 24 horas (anti-fraude). Solo el admin.
//  GET → { usd }   PUT { usd } → { usd }, auditado con el valor anterior.
import { ErrorApi, exigirUsuario, manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";
import { cambiarLimiteDiario, cambioDeLimite, limiteDiarioUsd } from "@/lib/pagos/limite-diario-admin";

export const GET = manejar(async () => {
  await exigirUsuario(["admin"]);
  return Response.json({ usd: await limiteDiarioUsd() });
});

export const PUT = manejar(async (req: Request) => {
  const admin = await exigirUsuario(["admin"]);
  const parsed = cambioDeLimite.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  return Response.json({ usd: await cambiarLimiteDiario(admin.id, parsed.data.usd) });
});
