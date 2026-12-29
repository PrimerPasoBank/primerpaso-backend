// Convierte un movimiento de la red en algo que cualquiera entiende.
import { cortarDir } from "@/lib/comun/format";

/** Lo que recibe la pantalla. El monto va en stroops, con signo y como texto. */
export type Movimiento = { id: string; tipo: TipoMovimiento; titulo: string; nota: string | null; stroops: string; fecha: string; link?: string };

export type Contexto = {
  /** Envíos hechos en la app, por hash. */
  envios: Map<string, { nombre: string; nota: string | null }>;
  aperturas: Set<string>;
  cuotas: Set<string>;
  garantias: Map<string, string>;
};

/** Una fila de movimientos_de: el movimiento con lo que se sabe de su transacción. */
export type FilaConContexto = {
  tx_hash: string;
  envio_nombre: string | null;
  envio_nota: string | null;
  hay_envio: boolean;
  es_apertura: boolean;
  es_cuota: boolean;
  garantia_tipo: string | null;
};

/** El contexto que usa `titulo`, armado con las filas que ya lo traen. */
export function contextoDe(filas: FilaConContexto[]): Contexto {
  const c: Contexto = { envios: new Map(), aperturas: new Set(), cuotas: new Set(), garantias: new Map() };
  for (const f of filas) {
    if (f.hay_envio) c.envios.set(f.tx_hash, { nombre: f.envio_nombre ?? "Otra persona", nota: f.envio_nota });
    if (f.es_apertura) c.aperturas.add(f.tx_hash);
    if (f.es_cuota) c.cuotas.add(f.tx_hash);
    if (f.garantia_tipo) c.garantias.set(f.tx_hash, f.garantia_tipo);
  }
  return c;
}

/**
 * Qué fue cada movimiento, en el idioma del dominio. La pantalla elige ícono y
 * filtro por el tipo; el título sale de una función pura por tipo.
 */
export const TIPOS_MOVIMIENTO = [
  "envio_enviado",
  "envio_recibido",
  "credito_recibido",
  "cuota_pagada",
  "garantia_bloqueada",
  "garantia_devuelta",
  "dinero_de_prueba",
  "externo_recibido",
  "externo_enviado",
] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

type Base = { direction: string; counterparty: string | null; tx_hash: string };
type Descripcion = { titulo: string; nota: string | null };

/** El tipo sale de lo que pasó en la transacción, no del monto ni de la dirección sola. */
export function tipoDe(m: Base, c: Contexto): TipoMovimiento {
  const entra = m.direction === "in";
  if (c.envios.has(m.tx_hash)) return entra ? "envio_recibido" : "envio_enviado";
  // Pagar una cuota también devuelve garantía en la misma operación.
  if (c.cuotas.has(m.tx_hash)) return entra ? "garantia_devuelta" : "cuota_pagada";
  if (c.aperturas.has(m.tx_hash) && entra) return "credito_recibido";
  const garantia = c.garantias.get(m.tx_hash);
  if (garantia) return garantia === "deposit" ? "garantia_bloqueada" : "garantia_devuelta";
  if (!m.counterparty) return "dinero_de_prueba";
  return entra ? "externo_recibido" : "externo_enviado";
}

const fijo = (titulo: string) => (): Descripcion => ({ titulo, nota: null });
const envio = (m: Base, c: Contexto): Descripcion => {
  const e = c.envios.get(m.tx_hash);
  return { titulo: e?.nombre ?? "Otra persona", nota: e?.nota ?? null };
};

/** Una función pura por tipo: el mismo movimiento siempre se describe igual. */
export const DESCRIBIR: Record<TipoMovimiento, (m: Base, c: Contexto) => Descripcion> = {
  envio_enviado: envio,
  envio_recibido: envio,
  credito_recibido: fijo("Crédito recibido"),
  cuota_pagada: fijo("Cuota pagada"),
  garantia_bloqueada: fijo("Garantía bloqueada"),
  garantia_devuelta: fijo("Garantía devuelta"),
  dinero_de_prueba: fijo("Dinero de prueba"),
  // Fuera de PrimerPaso no hay nombre: se muestra la cuenta acortada, como en un extracto.
  externo_recibido: (m) => ({ titulo: "Dinero recibido", nota: `De la cuenta ${cortarDir(m.counterparty ?? "")}` }),
  externo_enviado: (m) => ({ titulo: "Dinero enviado", nota: `A la cuenta ${cortarDir(m.counterparty ?? "")}` }),
};

export function titulo(m: Base, c: Contexto): Descripcion {
  return DESCRIBIR[tipoDe(m, c)](m, c);
}
