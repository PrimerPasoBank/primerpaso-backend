-- Uso del plan Familia en un período [desde, hasta): cuántas familias hay y
-- cuántas se movieron. Una familia se movió si dos de sus miembros activos se
-- enviaron dinero (envío confirmado) o uno le pidió dinero a otro.
-- Con esto el admin sabe cuándo el plan Familia puede empezar a cobrarse
-- (30% de familias activas, lib/negocio/planes.ts). Una sola consulta.
begin;

create or replace function public.uso_familias(p_desde timestamptz, p_hasta timestamptz)
returns table (familias int, activas int)
language sql stable security definer set search_path = public as $$
  with miembros as (
    select family_id, profile_id from family_members where status = 'active'
  ),
  movidas as (
    select a.family_id
      from transfers t
      join miembros a on a.profile_id = t.sender_id
      join miembros b on b.profile_id = t.recipient_id and b.family_id = a.family_id
     where t.status = 'confirmed' and t.confirmed_at >= p_desde and t.confirmed_at < p_hasta
    union
    select a.family_id
      from payment_requests r
      join miembros a on a.profile_id = r.collector_id
      join miembros b on b.profile_id = r.payer_id and b.family_id = a.family_id
     where r.payer_id is not null and r.created_at >= p_desde and r.created_at < p_hasta
  )
  select (select count(*) from families)::int, (select count(*) from movidas)::int;
$$;

revoke all on function public.uso_familias(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.uso_familias(timestamptz, timestamptz) to service_role;

commit;
