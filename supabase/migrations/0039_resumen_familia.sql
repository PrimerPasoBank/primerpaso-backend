-- Resumen del mes de una familia (beneficio del plan Familia): cuánto se
-- movió entre sus miembros activos y cuántos pedidos se hicieron, pagaron y
-- rechazaron en [desde, hasta). Solo totales de la familia: no muestra el
-- saldo de nadie. Una sola consulta.
begin;

create or replace function public.resumen_familia(p_familia uuid, p_desde timestamptz, p_hasta timestamptz)
returns table (envios int, movido bigint, pedidos int, pagados int, rechazados int)
language sql stable security definer set search_path = public as $$
  with miembros as (
    select profile_id from family_members where family_id = p_familia and status = 'active'
  ),
  e as (
    select count(*)::int as envios, coalesce(sum(t.amount_stroops), 0)::bigint as movido
      from transfers t
     where t.status = 'confirmed' and t.confirmed_at >= p_desde and t.confirmed_at < p_hasta
       and t.sender_id in (select profile_id from miembros)
       and t.recipient_id in (select profile_id from miembros)
  ),
  r as (
    select count(*)::int as pedidos,
           count(*) filter (where status = 'paid')::int as pagados,
           count(*) filter (where status = 'declined')::int as rechazados
      from payment_requests
     where payer_id is not null and created_at >= p_desde and created_at < p_hasta
       and collector_id in (select profile_id from miembros)
       and payer_id in (select profile_id from miembros)
  )
  select e.envios, e.movido, r.pedidos, r.pagados, r.rechazados from e, r;
$$;

revoke all on function public.resumen_familia(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.resumen_familia(uuid, timestamptz, timestamptz) to service_role;

commit;
