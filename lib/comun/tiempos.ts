// Tiempos por fase de cada pedido (sesión, base, red de Stellar), en la
// cabecera estándar Server-Timing. Se ven en las herramientas del navegador y
// en cualquier monitor, sin agregar dependencias: así se sabe qué optimizar
// con datos y no a ojo.
import { AsyncLocalStorage } from "node:async_hooks";

type Fases = Map<string, number>;
const actual = new AsyncLocalStorage<Fases>();

/** Corre `fn` con su propio registro de tiempos. */
export function conTiempos<T>(fn: () => T): { resultado: T; fases: Fases } {
  const fases: Fases = new Map();
  return { resultado: actual.run(fases, fn), fases };
}

/**
 * Mide una fase. Si la misma fase se repite en el pedido, se suman los tiempos.
 * Fuera de un pedido (pruebas, scripts) solo corre `fn`.
 */
export async function medir<T>(fase: string, fn: () => Promise<T>): Promise<T> {
  const fases = actual.getStore();
  if (!fases) return fn();
  const inicio = performance.now();
  try {
    return await fn();
  } finally {
    fases.set(fase, (fases.get(fase) ?? 0) + performance.now() - inicio);
  }
}

/** "sesion;dur=12.3, red;dur=80.0, total;dur=95.1". Solo letras, números, - y _. */
export function serverTiming(fases: Fases, total?: number): string {
  const partes = [...fases].filter(([f]) => /^[\w-]+$/.test(f)).map(([f, ms]) => `${f};dur=${ms.toFixed(1)}`);
  if (total !== undefined) partes.push(`total;dur=${total.toFixed(1)}`);
  return partes.join(", ");
}
