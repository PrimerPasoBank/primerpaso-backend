// Recordatorio de cuota: 3 días antes del vencimiento, un aviso a quien debe
// la cuota con cuánto es y cuándo vence. Lo corre un cron una vez al día; cada
// cuota se marca antes de avisar, así dos corridas no avisan dos veces.
import "server-only";
import { notificar } from "@/lib/comun/api";
import { cuotasPorRecordar, marcarRecordadas } from "@/lib/modulos/credito/adaptadores/repositorio";
import { montoDeCuota } from "@/lib/modulos/credito/dominio/cuota";

export const DIAS_ANTES = 3;
const DIA_MS = 86_400_000;

export async function recordarCuotas(ahora = new Date()): Promise<{ avisadas: number }> {
  const hasta = new Date(ahora.getTime() + DIAS_ANTES * DIA_MS);
  const cuotas = await cuotasPorRecordar(ahora, hasta);
  if (cuotas.length === 0) return { avisadas: 0 };
  const marcadas = new Set(await marcarRecordadas(cuotas.map((c) => c.id)));
  const avisar = cuotas.filter((c) => marcadas.has(c.id));
  await Promise.all(
    avisar.map((c) =>
      notificar(c.student_id, "installment_due_soon", {
        prestamo: c.onchain_loan_id,
        numero: c.number,
        total: c.total,
        monto: montoDeCuota(c),
        vence: c.due_at,
      }),
    ),
  );
  return { avisadas: avisar.length };
}
