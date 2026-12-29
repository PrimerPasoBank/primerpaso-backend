// Historial de la cuenta, por páginas (?antesDe=<id del último que se ve>),
// con filtros opcionales: ?filtro=entradas|salidas|credito, ?q=<nombre, nota,
// cuenta o monto> y ?mes=2026-12.
import { z } from "zod";
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { mensajeDeValidacion } from "@/lib/comun/validar";
import { filtrosSchema, hayFiltros } from "@/lib/pagos/filtros-movimientos";
import { actualizarCuenta, lectorActivo, listarMovimientos } from "@/lib/pagos/movimientos";

const cursor = z.string().regex(/^\d{19}-\d{10}$/).optional();

export const GET = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const url = new URL(req.url).searchParams;
  const antesDe = cursor.safeParse(url.get("antesDe") ?? undefined);
  if (!antesDe.success) throw new ErrorApi("No encontramos esa página");
  const filtros = filtrosSchema.safeParse({
    filtro: url.get("filtro") ?? undefined,
    q: url.get("q") ?? undefined,
    mes: url.get("mes") ?? undefined,
  });
  if (!filtros.success) throw new ErrorApi(mensajeDeValidacion(filtros.error));
  const pagina = { antesDe: antesDe.data, ...(hayFiltros(filtros.data) && { filtros: filtros.data }) };
  // Solo la primera página pone al día la cuenta. Con el lector activo los
  // movimientos ya están en la base: se cierran pendientes y se lista a la vez.
  if (antesDe.data) return Response.json(await listarMovimientos(user, pagina));
  if (lectorActivo()) {
    const [, lista] = await Promise.all([actualizarCuenta(user), listarMovimientos(user, pagina)]);
    return Response.json(lista);
  }
  await actualizarCuenta(user);
  return Response.json(await listarMovimientos(user, pagina));
});
