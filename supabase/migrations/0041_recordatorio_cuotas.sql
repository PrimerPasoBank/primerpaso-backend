-- Recordatorio de cuota 3 días antes. reminded_at dice cuándo se avisó, para
-- no avisar dos veces la misma cuota: el cron marca con
--   update ... set reminded_at = now() where id = ... and reminded_at is null
-- y solo avisa las filas que esa actualización devuelve.
-- El índice parcial guarda solo las cuotas sin pagar ni recordar, así la
-- búsqueda por fecha del cron no recorre las cuotas viejas.
begin;

alter table public.installments
  add column if not exists reminded_at timestamptz;

create index if not exists installments_por_recordar
  on public.installments (due_at)
  where paid_at is null and reminded_at is null;

commit;
