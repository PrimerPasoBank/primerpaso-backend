// Qué escribió el equipo en el buscador de clientes. Sin red ni base.

export type Busqueda =
  | { por: "handle"; valor: string }
  | { por: "email"; valor: string }
  | { por: "id"; valor: string }
  | { por: "cuenta"; valor: string }
  | { por: "nombre"; valor: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Dirección de Stellar: clásica (G…) o de contrato (C…). */
const CUENTA = /^[GC][A-Z2-7]{55}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HANDLE = /^@?[a-z0-9_]{3,20}$/i;

export const MINIMO_NOMBRE = 3;

/** null si el texto no alcanza para buscar (vacío o demasiado corto). */
export function interpretar(texto: string): Busqueda | null {
  const t = texto.trim();
  if (UUID.test(t)) return { por: "id", valor: t.toLowerCase() };
  if (CUENTA.test(t)) return { por: "cuenta", valor: t };
  if (EMAIL.test(t)) return { por: "email", valor: t.toLowerCase() };
  if (t.startsWith("@") && HANDLE.test(t)) return { por: "handle", valor: t.slice(1).toLowerCase() };
  // Un nombre: se quitan comodines de SQL para que nadie pida "todo".
  const nombre = t.replace(/[%_\\]/g, " ").replace(/\s+/g, " ").trim();
  if (nombre.length < MINIMO_NOMBRE) return null;
  return { por: "nombre", valor: nombre };
}
