// Recibo de un envío: lo que ve quien envió y, una vez confirmado, quien
// recibió. Lógica pura: el permiso y los datos se deciden aquí y se prueban
// sin base.
import type { Envio } from "@/lib/pagos/repositorio";

export type Parte = { nombre: string; handle: string | null };
export type Recibo = {
  id: string;
  /** Código corto para dictar por teléfono o buscar en soporte: "PP-1A2B3C4D". */
  codigo: string;
  rol: "enviado" | "recibido";
  estado: "pending" | "confirmed" | "failed";
  stroops: string;
  costoStroops: string;
  nota: string | null;
  fecha: string;
  de: Parte;
  para: Parte;
  hash: string | null;
};

export const codigoDe = (id: string) => `PP-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

/**
 * Quién puede ver el recibo: quien envió, siempre; quien recibió, solo si se
 * confirmó (un envío pendiente o fallido no es dinero recibido). Nadie más.
 */
export function rolEn(e: Pick<Envio, "sender_id" | "recipient_id" | "status">, perfilId: string): Recibo["rol"] | null {
  if (e.sender_id === perfilId) return "enviado";
  if (e.recipient_id === perfilId && e.status === "confirmed") return "recibido";
  return null;
}

export function armarRecibo(e: Envio, rol: Recibo["rol"], de: Parte, para: Parte): Recibo {
  return {
    id: e.id,
    codigo: codigoDe(e.id),
    rol,
    estado: e.status as Recibo["estado"],
    stroops: String(e.amount_stroops),
    costoStroops: String(e.fee_stroops),
    nota: e.note,
    fecha: e.confirmed_at ?? e.created_at,
    de,
    para,
    hash: e.status === "confirmed" ? e.tx_hash : null,
  };
}
