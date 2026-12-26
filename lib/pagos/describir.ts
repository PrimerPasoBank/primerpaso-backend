// Convierte un movimiento de la red en algo que cualquiera entiende.
import { cortarDir } from "@/lib/comun/format";

/** Lo que recibe la pantalla. El monto va en stroops, con signo y como texto. */
export type Movimiento = { id: string; titulo: string; nota: string | null; stroops: string; fecha: string; link?: string };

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

export function titulo(
  m: { direction: string; counterparty: string | null; tx_hash: string },
  c: Contexto,
): { titulo: string; nota: string | null } {
  const entra = m.direction === "in";
  const envio = c.envios.get(m.tx_hash);
  if (envio) return { titulo: envio.nombre, nota: envio.nota };

  // Pagar una cuota también devuelve garantía en la misma operación.
  if (c.cuotas.has(m.tx_hash)) return { titulo: entra ? "Garantía devuelta" : "Cuota pagada", nota: null };
  if (c.aperturas.has(m.tx_hash) && entra) return { titulo: "Crédito recibido", nota: null };
  const garantia = c.garantias.get(m.tx_hash);
  if (garantia) return { titulo: garantia === "deposit" ? "Garantía bloqueada" : "Garantía devuelta", nota: null };

  if (!m.counterparty) return { titulo: "Dinero de prueba", nota: null };
  // Fuera de PrimerPaso no hay nombre: se muestra la cuenta acortada, como en un extracto.
  const cuenta = cortarDir(m.counterparty);
  return entra ? { titulo: "Dinero recibido", nota: `De la cuenta ${cuenta}` } : { titulo: "Dinero enviado", nota: `A la cuenta ${cuenta}` };
}
