// La próxima cuota que tiene que pagar una persona, sin red ni base.

export type CuotaPendiente = {
  loan_id: string;
  number: number;
  due_at: string;
  principal_due: number;
  interest_due: number;
  paid_at: string | null;
  /** Cuotas del préstamo, para mostrar "3 de 6". */
  total: number;
};

export type ProximaCuota = {
  prestamoId: string;
  numero: number;
  total: number;
  vence: string;
  /** Capital más interés, en USD con centavos. */
  monto: number;
  atrasada: boolean;
  /** Días que faltan (o que pasaron, si está atrasada), redondeados hacia arriba. */
  dias: number;
};

const DIA_MS = 86_400_000;

/** Capital más interés, redondeado a centavos sin perder el último. */
export const montoDeCuota = (c: Pick<CuotaPendiente, "principal_due" | "interest_due">) =>
  Math.round((Number(c.principal_due) + Number(c.interest_due)) * 100) / 100;

/**
 * La cuota sin pagar que vence primero, entre todos los préstamos. Una cuota
 * con fecha de pago no cuenta, aunque se haya pagado tarde.
 */
export function proximaCuota(cuotas: CuotaPendiente[], ahora: Date): ProximaCuota | null {
  const sinPagar = cuotas.filter((c) => !c.paid_at).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at) || a.number - b.number);
  const c = sinPagar[0];
  if (!c) return null;
  const diferencia = Date.parse(c.due_at) - ahora.getTime();
  const atrasada = diferencia < 0;
  return {
    prestamoId: c.loan_id,
    numero: c.number,
    total: c.total,
    vence: c.due_at,
    monto: montoDeCuota(c),
    atrasada,
    dias: Math.ceil(Math.abs(diferencia) / DIA_MS),
  };
}
