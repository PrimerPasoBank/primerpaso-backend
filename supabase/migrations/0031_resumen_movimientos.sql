-- Resumen de un período (el mes que se ve en Movimientos): cuánto entró, cuánto
-- salió y cuántos movimientos hubo. Suma en la base con el índice
-- (perfil, fecha) de la 0030: no viaja ninguna fila a la API.
-- El rango [desde, hasta) lo arma la API con la hora de La Paz.
begin;

create or replace function public.resumen_movimientos(p_perfil uuid, p_desde timestamptz, p_hasta timestamptz)
returns table (entro bigint, salio bigint, cantidad int)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount_stroops) filter (where direction = 'in'), 0)::bigint,
         coalesce(sum(amount_stroops) filter (where direction = 'out'), 0)::bigint,
         count(*)::int
    from account_movements
   where profile_id = p_perfil and occurred_at >= p_desde and occurred_at < p_hasta;
$$;

revoke all on function public.resumen_movimientos(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.resumen_movimientos(uuid, timestamptz, timestamptz) to service_role;

commit;
