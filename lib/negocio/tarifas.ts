// Única fuente de precios (docs/modelo-negocio.md, sección 3).
// Hoy solo se usan envío y cobro, que son gratis; el cambio a Bs llega en la fase 2.

export type Servicio = "envio" | "cobro" | "cambio";
export type Plan = "gratis" | "familia";

const CENTAVO = 100_000n;
const GRATIS = { bps: 0n, minimo: 0n };
const TARIFAS: Record<Servicio, Record<Plan, { bps: bigint; minimo: bigint }>> = {
  envio: { gratis: GRATIS, familia: GRATIS },
  cobro: { gratis: GRATIS, familia: GRATIS },
  cambio: { gratis: { bps: 100n, minimo: 100n * CENTAVO }, familia: { bps: 60n, minimo: 80n * CENTAVO } },
};

/** Comisión en stroops, redondeada hacia arriba al centavo. */
export function comision(servicio: Servicio, plan: Plan, stroops: bigint): bigint {
  const { bps, minimo } = TARIFAS[servicio][plan];
  const porMonto = ((stroops * bps + 10_000n * CENTAVO - 1n) / (10_000n * CENTAVO)) * CENTAVO;
  return porMonto > minimo ? porMonto : minimo;
}

/**
 * Referencias para que los precios sigan siendo competitivos y rentables
 * (docs/negocio-precios.md). Si cambian, se revisan las tarifas.
 */
export const REFERENCIA = {
  /** Meru, pasar dólares a una cuenta en Bolivia: 1% + US$1 (público, dic 2026). */
  meruCambio: (stroops: bigint) => stroops / 100n + 100n * CENTAVO,
  /** Costo estimado de un cambio: US$0,60 del proveedor + US$0,15 de red y operación. */
  costoCambio: 75n * CENTAVO,
} as const;
