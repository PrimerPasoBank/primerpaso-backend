-- Métricas del neobanco para el equipo, calculadas en la base: con millones
-- de envíos, sumar en Postgres con índices es más barato que traer filas.
begin;

create index if not exists transfers_confirmados_por_fecha on public.transfers (confirmed_at) where status = 'confirmed';
create index if not exists payment_requests_por_fecha on public.payment_requests (created_at);
create index if not exists profiles_por_fecha on public.profiles (created_at);

-- Por día (en hora de Bolivia), desde p_desde: envíos confirmados y su
-- volumen, cobros creados y pagados, y altas de clientes.
create or replace function public.metricas_por_dia(p_desde timestamptz)
returns table (dia date, envios int, volumen_stroops bigint, cobros_creados int, cobros_pagados int, altas int)
language sql stable security definer set search_path = public as $$
  with
  e as (
    select (confirmed_at at time zone 'America/La_Paz')::date d, count(*)::int n, sum(amount_stroops)::bigint v
      from transfers where status = 'confirmed' and confirmed_at >= p_desde group by 1
  ),
  cc as (
    select (created_at at time zone 'America/La_Paz')::date d, count(*)::int n
      from payment_requests where created_at >= p_desde group by 1
  ),
  cp as (
    select (paid_at at time zone 'America/La_Paz')::date d, count(*)::int n
      from payment_requests where status = 'paid' and paid_at >= p_desde group by 1
  ),
  a as (
    select (created_at at time zone 'America/La_Paz')::date d, count(*)::int n
      from profiles where created_at >= p_desde and role not in ('operator', 'admin') group by 1
  ),
  dias as (select d from e union select d from cc union select d from cp union select d from a)
  select dias.d, coalesce(e.n, 0), coalesce(e.v, 0), coalesce(cc.n, 0), coalesce(cp.n, 0), coalesce(a.n, 0)
    from dias
    left join e on e.d = dias.d
    left join cc on cc.d = dias.d
    left join cp on cp.d = dias.d
    left join a on a.d = dias.d
   order by dias.d;
$$;

-- Totales de hoy: cuántos clientes hay y en qué punto del alta están.
create or replace function public.metricas_clientes()
returns table (clientes int, con_usuario int, con_passkey int, congeladas int)
language sql stable security definer set search_path = public as $$
  select
    count(*)::int,
    count(*) filter (where p.handle is not null)::int,
    count(*) filter (where exists (
      select 1 from wallets w where w.profile_id = p.id and w.is_primary and w.kind = 'contrato'))::int,
    count(*) filter (where p.frozen_at is not null)::int
  from profiles p
  where p.role not in ('operator', 'admin');
$$;

revoke all on function public.metricas_por_dia(timestamptz) from public, anon, authenticated;
revoke all on function public.metricas_clientes() from public, anon, authenticated;
grant execute on function public.metricas_por_dia(timestamptz) to service_role;
grant execute on function public.metricas_clientes() to service_role;

commit;
