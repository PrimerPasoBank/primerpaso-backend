// Reglas de un cobro, sin red ni base.

export type EstadoCobro = "open" | "paid" | "cancelled" | "declined";
export type Cobro = {
  id: string;
  code: string;
  collector_id: string;
  /** Pedido de dinero a una persona: solo ella lo paga o lo rechaza. */
  payer_id?: string | null;
  amount_stroops: number | null;
  concept: string;
  expires_at: string;
  status: EstadoCobro | string;
  transfer_id: string | null;
  paid_at: string | null;
  created_at: string;
};

/** Lo que ve quien abre el cobro: "vencido" no se guarda, se calcula. */
export type EstadoVisible = "abierto" | "pagado" | "cancelado" | "rechazado" | "vencido";

export const LARGO_CODIGO = 10;
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export const DIAS_POR_DEFECTO = 7;
export const DIAS_MAXIMO = 30;
/** Cobros abiertos que una persona puede tener a la vez. */
export const MAXIMO_ABIERTOS = 20;

/**
 * Código del enlace y del QR: 10 caracteres al azar sin los que se confunden
 * (0/O, 1/l/I). Con 57 símbolos son unos 10^17 códigos: no se pueden adivinar.
 */
export function generarCodigo(aleatorio: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  let codigo = "";
  // Se descartan los bytes que darían más peso a unas letras que a otras.
  const limite = 256 - (256 % ALFABETO.length);
  while (codigo.length < LARGO_CODIGO) {
    for (const b of aleatorio(LARGO_CODIGO * 2)) {
      if (b < limite && codigo.length < LARGO_CODIGO) codigo += ALFABETO[b % ALFABETO.length];
    }
  }
  return codigo;
}

export const esCodigo = (texto: string) => /^[A-Za-z0-9]{10}$/.test(texto);

/** Fecha de vencimiento: entre 1 y 30 días, 7 si no se dice. */
export function vencimiento(ahora: Date, dias = DIAS_POR_DEFECTO): Date {
  const d = Math.min(Math.max(Math.floor(dias), 1), DIAS_MAXIMO);
  return new Date(ahora.getTime() + d * 86_400_000);
}

export function estadoVisible(c: Pick<Cobro, "status" | "expires_at">, ahora: Date): EstadoVisible {
  if (c.status === "paid") return "pagado";
  if (c.status === "cancelled") return "cancelado";
  if (c.status === "declined") return "rechazado";
  return new Date(c.expires_at) <= ahora ? "vencido" : "abierto";
}

/**
 * Monto a pagar: el del cobro si lo tiene; si no, el que elige quien paga.
 * Si el cobro tiene monto, lo que mande quien paga no lo cambia.
 */
export function montoAPagar(c: Pick<Cobro, "amount_stroops">, elegido: bigint | null): bigint | null {
  if (c.amount_stroops !== null) return BigInt(c.amount_stroops);
  return elegido !== null && elegido > 0n ? elegido : null;
}

/** Motivo por el que no se puede pagar, o null si se puede. */
export function motivoParaNoPagar(
  c: Pick<Cobro, "status" | "expires_at" | "collector_id" | "payer_id">,
  pagadorId: string,
  ahora: Date,
): string | null {
  if (c.collector_id === pagadorId) return "No puedes pagar tu propio cobro";
  if (c.payer_id && c.payer_id !== pagadorId) return "Este pedido de dinero es para otra persona";
  switch (estadoVisible(c, ahora)) {
    case "pagado":
      return "Este cobro ya fue pagado";
    case "cancelado":
      return "Este cobro fue cancelado";
    case "rechazado":
      return "Rechazaste este pedido. Si cambiaste de idea, envía el dinero desde Enviar";
    case "vencido":
      return "Este cobro venció. Pídele uno nuevo a quien te cobra";
    default:
      return null;
  }
}
