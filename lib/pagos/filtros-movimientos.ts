// Filtros de Movimientos: lo que llega en la URL (?filtro=&q=&mes=) pasa a
// los parámetros de movimientos_de. Lógica pura, probada sin base.
import { z } from "zod";
import { textoAStroops } from "@/lib/pagos/montos";

export const FILTROS = ["todos", "entradas", "salidas", "credito"] as const;
export type Filtro = (typeof FILTROS)[number];

/** Bolivia no cambia de hora: el mes empieza a las 00:00 de La Paz (UTC−4). */
export const ZONA_LA_PAZ = "-04:00";

export const filtrosSchema = z.object({
  filtro: z.enum(FILTROS).default("todos"),
  // Un nombre, una nota, una cuenta o un monto. Más de 40 letras no es una búsqueda.
  q: z
    .string()
    .trim()
    .max(40, "Busca con menos de 40 letras")
    .optional()
    .transform((v) => v || undefined),
  mes: z
    .string()
    .regex(/^20\d\d-(0[1-9]|1[0-2])$/, "Elige un mes como 2026-12")
    .optional(),
});
export type Filtros = z.infer<typeof filtrosSchema>;

/** [desde, hasta) del mes "2026-12", con la hora de La Paz. */
export function rangoDelMes(mes: string): { desde: string; hasta: string } {
  const [anio, m] = mes.split("-").map(Number);
  const siguiente = m === 12 ? `${anio + 1}-01` : `${anio}-${String(m + 1).padStart(2, "0")}`;
  return { desde: `${mes}-01T00:00:00${ZONA_LA_PAZ}`, hasta: `${siguiente}-01T00:00:00${ZONA_LA_PAZ}` };
}

/** "10", "10,50" o "10.5" también buscan ese monto exacto; "abc" solo como texto. */
export function montoDe(q: string): number | undefined {
  try {
    return Number(textoAStroops(q));
  } catch {
    return undefined;
  }
}

type Parametros = {
  p_direccion?: string;
  p_credito?: boolean;
  p_texto?: string;
  p_monto?: number;
  p_desde?: string;
  p_hasta?: string;
};

/** Solo los parámetros que filtran: sin filtros, la llamada es la de siempre. */
export function parametrosDe(f: Partial<Filtros>): Parametros {
  const p: Parametros = {};
  if (f.filtro === "entradas") p.p_direccion = "in";
  if (f.filtro === "salidas") p.p_direccion = "out";
  if (f.filtro === "credito") p.p_credito = true;
  if (f.q) {
    p.p_texto = f.q;
    const monto = montoDe(f.q);
    if (monto !== undefined) p.p_monto = monto;
  }
  if (f.mes) {
    const r = rangoDelMes(f.mes);
    p.p_desde = r.desde;
    p.p_hasta = r.hasta;
  }
  return p;
}

export const hayFiltros = (f: Partial<Filtros>) => Object.keys(parametrosDe(f)).length > 0;

/** El mes ("2026-12") en que cae una fecha según la hora de La Paz. */
export function mesDe(fecha: Date): string {
  return new Date(fecha.getTime() - 4 * 3_600_000).toISOString().slice(0, 7);
}
