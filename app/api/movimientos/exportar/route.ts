// CSV con los movimientos de un mes (?mes=2026-12; sin él, el mes actual en
// La Paz). Tope de filas para que un pedido no lea una cuenta entera, y de
// frecuencia porque cada archivo recorre varias páginas de la base.
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { mensajeDeValidacion } from "@/lib/comun/validar";
import { limitarAuth } from "@/lib/seguridad/limite";
import { filtrosSchema, mesDe } from "@/lib/pagos/filtros-movimientos";
import { listarMovimientos } from "@/lib/pagos/movimientos";
import { movimientosACsv, TOPE_FILAS } from "@/lib/pagos/csv-movimientos";
import type { Movimiento } from "@/lib/pagos/describir";

const POR_VUELTA = 100;

export const GET = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const limite = await limitarAuth(req, "exportar-movimientos", user.email);
  if (limite) return limite;
  const mes = filtrosSchema.shape.mes.safeParse(new URL(req.url).searchParams.get("mes") ?? undefined);
  if (!mes.success) throw new ErrorApi(mensajeDeValidacion(mes.error));
  const elMes = mes.data ?? mesDe(new Date());

  // Página tras página del mes, con el cursor, hasta el tope.
  const filas: Movimiento[] = [];
  let antesDe: string | undefined;
  let hayMas = true;
  while (hayMas && filas.length < TOPE_FILAS) {
    const pagina = await listarMovimientos(user, { antesDe, limite: POR_VUELTA, filtros: { mes: elMes } });
    filas.push(...pagina.movimientos);
    hayMas = pagina.hayMas;
    antesDe = pagina.movimientos.at(-1)?.id;
  }
  // Si al llegar al tope la base todavía tenía más, el archivo no está completo.
  const recortado = hayMas;

  return new Response(movimientosACsv(filas), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="primerpaso-movimientos-${elMes}.csv"`,
      "Cache-Control": "private, no-store",
      // La pantalla avisa si el mes tenía más de lo que cabe en un archivo.
      "X-Filas": String(filas.length),
      ...(recortado && { "X-Recortado": "true" }),
    },
  });
});
