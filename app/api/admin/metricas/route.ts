// Métricas del neobanco: ?dias=7, 30 o 90 (30 si no se dice).
import { exigirUsuario, manejar } from "@/lib/comun/api";
import { metricas } from "@/lib/modulos/admin/aplicacion/metricas";
import { PERIODOS, type Periodo } from "@/lib/modulos/admin/dominio/metricas";

export const GET = manejar(async (req: Request) => {
  await exigirUsuario(["operator", "admin"]);
  const pedido = Number(new URL(req.url).searchParams.get("dias"));
  const dias: Periodo = (PERIODOS as readonly number[]).includes(pedido) ? (pedido as Periodo) : 30;
  return Response.json(await metricas(dias));
});
