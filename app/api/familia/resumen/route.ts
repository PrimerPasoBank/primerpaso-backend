// Resumen del mes de mi familia (?mes=2026-12; sin él, el mes actual en La Paz).
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { mensajeDeValidacion } from "@/lib/comun/validar";
import { filtrosSchema, mesDe } from "@/lib/pagos/filtros-movimientos";
import { resumenDeFamilia } from "@/lib/modulos/familia/aplicacion/resumen";

const mesSchema = filtrosSchema.shape.mes;

export const GET = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const mes = mesSchema.safeParse(new URL(req.url).searchParams.get("mes") ?? undefined);
  if (!mes.success) throw new ErrorApi(mensajeDeValidacion(mes.error));
  const resumen = await resumenDeFamilia(user, mes.data ?? mesDe(new Date()));
  return Response.json({ resumen }, { headers: { "Cache-Control": "private, no-store" } });
});
