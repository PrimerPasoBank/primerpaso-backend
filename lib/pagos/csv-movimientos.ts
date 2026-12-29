// CSV de los movimientos de un mes, para abrir en Excel o Google Sheets con la
// configuración de Bolivia: separador ";", coma decimal y UTF-8 con BOM (si no,
// Excel muestra mal las tildes). Lógica pura.
import type { Movimiento } from "@/lib/pagos/describir";
import { STROOPS_POR_USDC } from "@/lib/pagos/montos";

export const TOPE_FILAS = 1000;
const BOM = "\uFEFF";
const COLUMNAS = ["Fecha", "Movimiento", "Detalle", "Monto (USD)", "Comprobante"];

/**
 * Una celda segura: entre comillas, con las comillas duplicadas, y si empieza
 * con = + - @ o tabulación se le antepone un apóstrofo para que la hoja de
 * cálculo no la ejecute como fórmula (inyección de CSV).
 */
export function celda(valor: string): string {
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return `"${seguro.replace(/"/g, '""')}"`;
}

/** "2026-12-28 11:05" en la hora de La Paz (UTC−4, sin horario de verano). */
export function fechaLaPaz(iso: string): string {
  return new Date(new Date(iso).getTime() - 4 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
}

/** Stroops con signo → "-10,50": dos decimales y coma, sin separador de miles. */
export function montoCsv(stroops: string): string {
  const n = BigInt(stroops);
  const abs = n < 0n ? -n : n;
  const centavos = (abs + STROOPS_POR_USDC / 200n) / (STROOPS_POR_USDC / 100n);
  return `${n < 0n ? "-" : ""}${centavos / 100n},${String(centavos % 100n).padStart(2, "0")}`;
}

export function movimientosACsv(lista: Movimiento[]): string {
  const filas = lista.map((m) => [celda(fechaLaPaz(m.fecha)), celda(m.titulo), celda(m.nota ?? ""), montoCsv(m.stroops), celda(m.link ?? "")].join(";"));
  return BOM + [COLUMNAS.map(celda).join(";"), ...filas].join("\r\n") + "\r\n";
}
