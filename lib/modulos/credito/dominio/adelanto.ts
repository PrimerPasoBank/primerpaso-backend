// Pago adelantado: saldar el crédito hoy y cuánto interés se ahorra.
// Misma matemática que el contrato `loan` (enteros en stroops):
//   - el interés de un periodo se cobra al empezar: saldo · rate_bps / 10000 / 12
//   - el periodo 1 corre hasta first_due_ts; después uno por cada period_seconds
//   - el capital que se debe tener pagado al terminar la cuota k es principal / n · k
// Saldar hoy cuesta el capital que falta más el interés ya corrido; el ahorro
// es el interés de los periodos que todavía no empezaron.

export type PrestamoParaAdelantar = {
  principal: bigint;
  principalPaid: bigint;
  installments: number;
  rateBps: number;
  firstDueTs: bigint;
  periodSeconds: bigint;
};

const BPS = 10_000n;
const MESES = 12n;

/** Periodos ya empezados a la fecha `ahora` (segundos), como `periodos_iniciados` del contrato. */
export function periodosIniciados(p: Pick<PrestamoParaAdelantar, "firstDueTs" | "periodSeconds" | "installments">, ahora: bigint): number {
  const n = ahora <= p.firstDueTs ? 1n : 2n + (ahora - p.firstDueTs - 1n) / p.periodSeconds;
  return Number(n < BigInt(p.installments) ? n : BigInt(p.installments));
}

/** Capital que debe estar pagado al terminar la cuota k (`capital_acumulado_cuota`). */
const capitalAcumulado = (p: PrestamoParaAdelantar, k: number) =>
  k >= p.installments ? p.principal : (p.principal / BigInt(p.installments)) * BigInt(k);

/** Interés de los periodos que faltan empezar, si se sigue pagando según el calendario. */
export function interesPorVenir(p: PrestamoParaAdelantar, ahora: bigint): bigint {
  let total = 0n;
  for (let k = periodosIniciados(p, ahora) + 1; k <= p.installments; k++) {
    const exigido = capitalAcumulado(p, k - 1);
    const pagado = p.principalPaid > exigido ? p.principalPaid : exigido;
    const saldo = p.principal - pagado;
    if (saldo > 0n) total += (saldo * BigInt(p.rateBps)) / BPS / MESES;
  }
  return total;
}

export type CotizacionAdelanto = { capital: bigint; interes: bigint; total: bigint; ahorro: bigint };

/** Lo que cuesta saldar hoy, con la cotización del contrato (`quote_next_payment`). */
export function cotizarAdelanto(
  p: PrestamoParaAdelantar,
  q: { interestDue: bigint; principalOutstanding: bigint },
  ahora: bigint,
): CotizacionAdelanto {
  return {
    capital: q.principalOutstanding,
    interes: q.interestDue,
    total: q.principalOutstanding + q.interestDue,
    ahorro: interesPorVenir(p, ahora),
  };
}
