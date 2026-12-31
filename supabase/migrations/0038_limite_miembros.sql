-- Límite mensual por miembro (control para padres, parte del plan Familia).
--
-- El dueño puede fijar cuánto puede pedir cada miembro en un mes. Sin límite,
-- null. pedido_del_mes suma lo que una persona pidió a otra desde el inicio del
-- mes: los pedidos abiertos y los pagados; los rechazados y cancelados no
-- cuentan. Usa el índice payment_requests_cobrador (collector_id, created_at).
begin;

alter table public.family_members add column monthly_limit_stroops bigint;
alter table public.family_members add constraint family_members_limite_positivo
  check (monthly_limit_stroops is null or monthly_limit_stroops > 0);

create or replace function public.pedido_del_mes(p_perfil uuid, p_desde timestamptz) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount_stroops), 0)::bigint
    from payment_requests
   where collector_id = p_perfil
     and payer_id is not null
     and status in ('open', 'paid')
     and created_at >= p_desde;
$$;

revoke all on function public.pedido_del_mes(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.pedido_del_mes(uuid, timestamptz) to service_role;

commit;
