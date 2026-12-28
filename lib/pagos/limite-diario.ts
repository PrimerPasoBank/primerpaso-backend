// Límite de envío por persona en 24 horas móviles. Cuenta lo confirmado y lo
// pendiente (un envío en camino ya comprometió ese dinero). Lógica pura.
import { dinero } from "@/lib/comun/format";

const STROOPS_POR_USD = 10_000_000n;
export const VENTANA_MS = 24 * 60 * 60 * 1000;

/** "1000" o 250.5 (numeric de la base) → stroops, sin float. */
export function usdAStroops(usd: number | string): bigint {
  const [entero, dec = ""] = String(usd).split(".");
  return BigInt(entero) * STROOPS_POR_USD + BigInt(dec.slice(0, 7).padEnd(7, "0"));
}

/** Mensaje para la persona si este envío pasa el límite; null si entra. */
export function revisarLimiteDiario(d: { enviado: bigint; monto: bigint; limiteUsd: number | string }): string | null {
  const limite = usdAStroops(d.limiteUsd);
  if (d.enviado + d.monto <= limite) return null;
  const queda = limite > d.enviado ? limite - d.enviado : 0n;
  return queda > 0n
    ? `Por seguridad puedes enviar hasta ${dinero(limite)} cada 24 horas. Hoy te quedan ${dinero(queda)}`
    : `Por seguridad puedes enviar hasta ${dinero(limite)} cada 24 horas y ya llegaste. Podrás enviar de nuevo mañana`;
}
