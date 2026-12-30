-- Resumen de cobros de una persona para la pantalla Cobrar:
--   cobrado, pagos: lo que le llegó por sus cobros en el período [desde, hasta)
--     (un segundo pago del mismo cobro también le llegó, así que cuenta);
--   abiertos, por_cobrar: sus cobros abiertos y sin vencer ahora, y la suma
--     de los que fijan monto.
-- Una sola consulta: no viaja ninguna fila a la API. El rango lo arma la API
-- con la hora de La Paz.
begin;

create index if not exists transfers_cobros_recibidos
  on public.transfers (recipient_id, confirmed_at)
  where payment_request_id is not null and status = 'confirmed';

create or replace function public.resumen_cobros(p_perfil uuid, p_desde timestamptz, p_hasta timestamptz)
returns table (cobrado bigint, pagos int, abiertos int, por_cobrar bigint)
language sql stable security definer set search_path = public as $$
  select coalesce(r.cobrado, 0)::bigint, coalesce(r.pagos, 0)::int, coalesce(a.abiertos, 0)::int, coalesce(a.por_cobrar, 0)::bigint
    from (select sum(amount_stroops) as cobrado, count(*) as pagos
            from transfers
           where recipient_id = p_perfil
             and payment_request_id is not null
             and status = 'confirmed'
             and confirmed_at >= p_desde and confirmed_at < p_hasta) r,
         (select count(*) as abiertos, sum(amount_stroops) as por_cobrar
            from payment_requests
           where collector_id = p_perfil and status = 'open' and expires_at > now()) a;
$$;

revoke all on function public.resumen_cobros(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.resumen_cobros(uuid, timestamptz, timestamptz) to service_role;

commit;
