-- Resumen del panel del admin calculado en la base.
--
-- /api/admin/overview traía todas las filas de platform_revenue y de loans
-- para sumarlas en el servidor: con millones de filas son megas por pedido y
-- segundos de transferencia. Ahora la base devuelve solo los totales.
begin;

create index if not exists loans_por_contrato_estado on public.loans (loan_contract_id, status);

create or replace function public.resumen_cartera(p_contrato text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ingresos', (
      select jsonb_build_object(
        'total', coalesce(sum(amount_usd), 0),
        'interes', coalesce(sum(amount_usd) filter (where type = 'interest'), 0),
        'originacion', coalesce(sum(amount_usd) filter (where type = 'origination'), 0),
        'recargos', coalesce(sum(amount_usd) filter (where type = 'late_fee'), 0))
      from public.platform_revenue),
    'cartera', (
      select jsonb_build_object(
        'activos', count(*) filter (where status = 'active'),
        'pagados', count(*) filter (where status = 'repaid'),
        'liquidados', count(*) filter (where status = 'liquidated'),
        'capitalPrestado', coalesce(sum(principal), 0),
        'saldoPorCobrar', coalesce(sum(outstanding) filter (where status = 'active'), 0))
      from public.loans
      where loan_contract_id = p_contrato));
$$;

revoke all on function public.resumen_cartera(text) from public, anon, authenticated;
grant execute on function public.resumen_cartera(text) to service_role;

commit;
