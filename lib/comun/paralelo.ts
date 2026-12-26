// Mapea con un máximo de tareas a la vez.
//
// Promise.all sobre una lista lanza todas las consultas juntas: con cien
// préstamos son cien simulaciones al RPC de Stellar en el mismo instante, y
// el RPC limita por IP. Con un tope, la lista tarda casi lo mismo y no se
// dispara el límite ni se ahoga el pool de conexiones.
export async function mapearConTope<T, R>(items: readonly T[], tope: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const resultados = new Array<R>(items.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < items.length) {
      const i = siguiente++;
      resultados[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(tope, items.length)) }, trabajador));
  return resultados;
}
