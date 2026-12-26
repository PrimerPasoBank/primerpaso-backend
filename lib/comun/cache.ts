// Caché en memoria de cada servidor, para datos que se leen mucho y cambian
// poco. Dos ideas:
//  - Vence sola (ms): un servidor nunca muestra algo más viejo que eso.
//  - Una sola carga a la vez por clave ("single flight"): si mil pedidos piden
//    lo mismo al mismo tiempo, va uno a la base y los demás esperan ese
//    resultado. Así un pico de tráfico no se convierte en un pico en la base.
// Un error no se guarda: el siguiente pedido vuelve a intentar.

type Entrada<T> = { valor: T; vence: number };

export type CachePorClave<K, T> = {
  leer(clave: K): Promise<T>;
  olvidar(clave?: K): void;
  /** Entradas guardadas (para pruebas y métricas). */
  tamano(): number;
};

export function cachePorClave<K, T>(
  cargar: (clave: K) => Promise<T>,
  { ms, maximo = 10_000, ahora = Date.now }: { ms: number; maximo?: number; ahora?: () => number },
): CachePorClave<K, T> {
  const guardado = new Map<K, Entrada<T>>();
  const enCurso = new Map<K, Promise<T>>();

  return {
    async leer(clave) {
      const e = guardado.get(clave);
      if (e && e.vence > ahora()) return e.valor;
      const pendiente = enCurso.get(clave);
      if (pendiente) return pendiente;
      const carga = cargar(clave)
        .then((valor) => {
          // Memoria acotada: se descarta la entrada más vieja (orden de inserción).
          if (!guardado.has(clave) && guardado.size >= maximo) guardado.delete(guardado.keys().next().value as K);
          guardado.delete(clave);
          guardado.set(clave, { valor, vence: ahora() + ms });
          return valor;
        })
        .finally(() => enCurso.delete(clave));
      enCurso.set(clave, carga);
      return carga;
    },
    olvidar(clave) {
      if (clave === undefined) guardado.clear();
      else guardado.delete(clave);
    },
    tamano: () => guardado.size,
  };
}

/** Lo mismo para un único valor (parámetros, configuración). */
export function cacheUnica<T>(cargar: () => Promise<T>, opciones: { ms: number; ahora?: () => number }) {
  const c = cachePorClave<"_", T>(() => cargar(), { ...opciones, maximo: 1 });
  return { leer: () => c.leer("_"), olvidar: () => c.olvidar() };
}
