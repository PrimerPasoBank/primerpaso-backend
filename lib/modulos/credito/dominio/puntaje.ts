// Puntaje crediticio explicado en palabras. Los números son los del contrato
// `history` (primerpaso-contracts/contracts/history/src/lib.rs):
//   PUNTAJE_BASE 500, PUNTOS_A_TIEMPO +20, PUNTOS_ATRASO −40,
//   PUNTOS_DEFAULT −150, entre PUNTAJE_MIN 300 y PUNTAJE_MAX 850.
// El puntaje que se muestra es el que devuelve el contrato; aquí solo se
// explica de dónde sale.

export const PUNTAJE = { base: 500, aTiempo: 20, atraso: -40, impago: -150, minimo: 300, maximo: 850 } as const;

export type Registro = { aTiempo: number; atrasadas: number; defaults: number };
export type Explicacion = {
  puntaje: number;
  nivel: string;
  partes: { texto: string; puntos: number }[];
  consejo: string;
};

/** La misma cuenta que `get_score` del contrato. */
export function calcularPuntaje(r: Registro): number {
  const p = PUNTAJE.base + r.aTiempo * PUNTAJE.aTiempo + r.atrasadas * PUNTAJE.atraso + r.defaults * PUNTAJE.impago;
  return Math.min(PUNTAJE.maximo, Math.max(PUNTAJE.minimo, p));
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function nivelDe(puntaje: number, r: Registro): string {
  if (r.aTiempo + r.atrasadas + r.defaults === 0) return "Sin historial todavía";
  if (puntaje >= 700) return "Muy bueno";
  if (puntaje >= 600) return "Bueno";
  if (puntaje >= PUNTAJE.base) return "En construcción";
  return "Por mejorar";
}

/** De dónde sale el puntaje, qué tan bueno es y qué hacer para subirlo. */
export function explicarPuntaje(p: Registro & { puntaje: number }): Explicacion {
  const partes: Explicacion["partes"] = [{ texto: `Todos empiezan con ${PUNTAJE.base}`, puntos: PUNTAJE.base }];
  if (p.aTiempo > 0) partes.push({ texto: plural(p.aTiempo, "cuota a tiempo", "cuotas a tiempo"), puntos: p.aTiempo * PUNTAJE.aTiempo });
  if (p.atrasadas > 0) partes.push({ texto: plural(p.atrasadas, "cuota con atraso", "cuotas con atraso"), puntos: p.atrasadas * PUNTAJE.atraso });
  if (p.defaults > 0) partes.push({ texto: plural(p.defaults, "crédito sin pagar", "créditos sin pagar"), puntos: p.defaults * PUNTAJE.impago });

  let consejo = `Cada cuota que pagas a tiempo te suma ${PUNTAJE.aTiempo} puntos.`;
  if (p.defaults > 0) {
    consejo = `Un crédito sin pagar resta ${-PUNTAJE.impago} puntos. Pagar a tiempo un crédito nuevo es la forma de recuperarlos.`;
  } else if (p.atrasadas > 0) {
    consejo = `Un atraso resta ${-PUNTAJE.atraso} puntos: paga antes de la fecha y recuperas ${PUNTAJE.aTiempo} por cuota.`;
  } else if (p.puntaje >= PUNTAJE.maximo) {
    consejo = "Tienes el puntaje más alto. Sigue pagando a tiempo para mantenerlo.";
  }
  return { puntaje: p.puntaje, nivel: nivelDe(p.puntaje, p), partes, consejo };
}
