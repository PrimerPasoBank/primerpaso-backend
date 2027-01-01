-- Envíos confirmados por fecha. uso_familias (la métrica que dice cuándo se
-- puede cobrar el plan Familia) cuenta los envíos de un mes: sin este índice
-- recorre todos los envíos de la historia; con él, solo los del mes.
begin;

create index if not exists transfers_confirmados_por_fecha
  on public.transfers (confirmed_at)
  where status = 'confirmed';

commit;
