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
  return { titulo: entra ? "Recibido de otra cuenta" : "Enviado a otra cuenta", nota: cortarDir(m.counterparty) };
}
