// Salud del lector único de la red (docs/lector.md). Sin red ni base.

/** Un ledger de Stellar cierra cada 5 segundos, más o menos. */
export const SEGUNDOS_POR_LEDGER = 5;
/** Hasta 1 minuto de atraso es normal: el lector lee por rondas. */
export const ATRASO_NORMAL = 12;
/** Si el cursor no se mueve en 5 minutos, el proceso se cayó. */
export const SEGUNDOS_DETENIDO = 300;

export type EstadoLector = "al_dia" | "atrasado" | "detenido" | "sin_datos";

export type SaludLector = {
  estado: EstadoLector;
  /** Ledgers que le faltan por leer, si se sabe. */
  atraso: number | null;
  /** Atraso aproximado en segundos. */
  segundosDeAtraso: number | null;
  /** Segundos desde que avanzó el cursor por última vez. */
  segundosSinAvanzar: number | null;
};

export function saludDelLector(p: {
  ledgerLector: number | null;
  actualizado: string | null;
  ultimoLedgerRed: number | null;
  ahora: Date;
}): SaludLector {
  if (p.ledgerLector === null || !p.actualizado) {
    return { estado: "sin_datos", atraso: null, segundosDeAtraso: null, segundosSinAvanzar: null };
  }
  const segundosSinAvanzar = Math.max(0, Math.round((p.ahora.getTime() - new Date(p.actualizado).getTime()) / 1000));
  const atraso = p.ultimoLedgerRed === null ? null : Math.max(0, p.ultimoLedgerRed - p.ledgerLector);
  const segundosDeAtraso = atraso === null ? null : atraso * SEGUNDOS_POR_LEDGER;
  const estado: EstadoLector =
    segundosSinAvanzar > SEGUNDOS_DETENIDO ? "detenido" : atraso !== null && atraso > ATRASO_NORMAL ? "atrasado" : "al_dia";
  return { estado, atraso, segundosDeAtraso, segundosSinAvanzar };
}
