// Cotización para saldar un crédito hoy: cuánto cuesta y cuánto interés se
// ahorra frente a seguir pagando según el calendario. La pueden pedir el
// estudiante, su garante y quien puso la garantía.
import "server-only";
import type { Usuario } from "@/lib/seguridad/auth";
import { ErrorApi } from "@/lib/comun/api";
import { aUsdc, cotizarPago, leerPrestamo } from "@/lib/cadena/soroban";
import { puedeVerPrestamo } from "@/lib/modulos/credito/aplicacion/prestamos";
import { prestamoPorId } from "@/lib/modulos/credito/adaptadores/repositorio";
import { cotizarAdelanto } from "@/lib/modulos/credito/dominio/adelanto";

export type Adelanto = { capital: number; interes: number; total: number; ahorro: number };

export async function adelantoDe(user: Usuario, loanId: number, ahora = new Date()): Promise<Adelanto> {
  const fila = await prestamoPorId(loanId);
  if (!fila) throw new ErrorApi("No encontramos ese crédito", 404);
  if (!(await puedeVerPrestamo(fila, user))) throw new ErrorApi("Este crédito no es tuyo", 403);
  if (fila.status !== "active") throw new ErrorApi("Este crédito ya no está activo: no tiene nada que adelantar");

  const [p, q] = await Promise.all([leerPrestamo(loanId), cotizarPago(loanId)]);
  if (!p || !q) throw new ErrorApi("No pudimos calcular cuánto te falta. Intenta de nuevo en un momento", 502);
  const c = cotizarAdelanto(
    {
      principal: BigInt(p.principal),
      principalPaid: BigInt(p.principal_paid),
      installments: p.installments,
      rateBps: p.terms.rate_bps,
      firstDueTs: BigInt(p.first_due_ts),
      periodSeconds: BigInt(p.period_seconds),
    },
    { interestDue: BigInt(q.interest_due), principalOutstanding: BigInt(q.principal_outstanding) },
    BigInt(Math.floor(ahora.getTime() / 1000)),
  );
  return { capital: aUsdc(c.capital), interes: aUsdc(c.interes), total: aUsdc(c.total), ahorro: aUsdc(c.ahorro) };
}
