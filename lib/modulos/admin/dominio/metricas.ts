// Cómo se leen las métricas: una serie sin huecos y la comparación con el
// período anterior. Sin red ni base.

export type Dia = { dia: string; envios: number; volumen: bigint; cobrosCreados: number; cobrosPagados: number; altas: number };
export type Totales = Omit<Dia, "dia">;

export const PERIODOS = [7, 30, 90] as const;
export type Periodo = (typeof PERIODOS)[number];

const vacio = (dia: string): Dia => ({ dia, envios: 0, volumen: 0n, cobrosCreados: 0, cobrosPagados: 0, altas: 0 });

/** "2026-12-01" del día `hoy` menos `n` días. */
export function diaAntes(hoy: string, n: number): string {
  const d = new Date(`${hoy}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Los `n` días que terminan en `hoy`, con 0 en los días sin movimiento. */
export function serie(filas: Dia[], hoy: string, n: number): Dia[] {
  const por = new Map(filas.map((f) => [f.dia, f]));
  return Array.from({ length: n }, (_, i) => {
    const dia = diaAntes(hoy, n - 1 - i);
    return por.get(dia) ?? vacio(dia);
  });
}

export function sumar(dias: Dia[]): Totales {
  return dias.reduce<Totales>(
    (t, d) => ({
      envios: t.envios + d.envios,
      volumen: t.volumen + d.volumen,
      cobrosCreados: t.cobrosCreados + d.cobrosCreados,
      cobrosPagados: t.cobrosPagados + d.cobrosPagados,
      altas: t.altas + d.altas,
    }),
    { envios: 0, volumen: 0n, cobrosCreados: 0, cobrosPagados: 0, altas: 0 },
  );
}

/** Cambio porcentual redondeado. null si antes no había nada con qué comparar. */
export function variacion(actual: number | bigint, anterior: number | bigint): number | null {
  const a = Number(actual);
  const b = Number(anterior);
  if (b === 0) return null;
  return Math.round(((a - b) / b) * 100);
}

/** Qué parte de los cobros creados se pagó, en porcentaje. */
export const tasaDeCobro = (t: Pick<Totales, "cobrosCreados" | "cobrosPagados">) =>
  t.cobrosCreados === 0 ? null : Math.round((t.cobrosPagados / t.cobrosCreados) * 100);
