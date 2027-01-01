// Uso del plan Familia en el mes (?mes=2026-12; sin él, el mes actual en La
// Paz). Solo el admin: decide cuándo empezar a cobrar el plan.
import { ErrorApi, exigirUsuario, manejar } from "@/lib/comun/api";
import { mensajeDeValidacion } from "@/lib/comun/validar";
import { filtrosSchema, mesDe } from "@/lib/pagos/filtros-movimientos";
import { usoDelPlanFamilia } from "@/lib/modulos/admin/aplicacion/plan-familia";

const mesSchema = filtrosSchema.shape.mes;

export const GET = manejar(async (req: Request) => {
  await exigirUsuario(["admin"]);
  const mes = mesSchema.safeParse(new URL(req.url).searchParams.get("mes") ?? undefined);
  if (!mes.success) throw new ErrorApi(mensajeDeValidacion(mes.error));
  return Response.json({ uso: await usoDelPlanFamilia(mes.data ?? mesDe(new Date())) });
});
