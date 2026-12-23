// Montos exactos: en la app son bigint en stroops (7 decimales), nunca float.

export const STROOPS_POR_USDC = 10_000_000n;

/**
 * "20", "20,5" o "20.50" → stroops. Lanza si no es claro: "1.000" puede ser mil
 * o uno, y con dinero no se adivina.
 */
export function textoAStroops(texto: string): bigint {
  const t = /^([0-9]{1,8})(?:[.,]([0-9]{1,2}))?$/.exec(texto.trim());
  if (!t) throw new Error("Escribe el monto sin separador de miles y con 2 decimales como máximo. Ej.: 1250,50");
  const n = BigInt(t[1]) * STROOPS_POR_USDC + BigInt((t[2] ?? "").padEnd(7, "0"));
  if (n === 0n) throw new Error("El monto debe ser mayor que cero");
  return n;
}

/** Stroops → "1.234,50", sin perder decimales. */
export function stroopsATexto(n: bigint): string {
  const abs = n < 0n ? -n : n;
  const entero = String(abs / STROOPS_POR_USDC).replace(/\B(?=(\d{3})+$)/g, ".");
  const decimales = String(abs % STROOPS_POR_USDC).padStart(7, "0").replace(/0{1,5}$/, "");
  return `${n < 0n ? "-" : ""}${entero},${decimales}`;
}

/** Stroops → "1234.5000000", como lo pide el SDK de Stellar. */
export function stroopsADecimal(n: bigint): string {
  return `${n / STROOPS_POR_USDC}.${String(n % STROOPS_POR_USDC).padStart(7, "0")}`;
}
