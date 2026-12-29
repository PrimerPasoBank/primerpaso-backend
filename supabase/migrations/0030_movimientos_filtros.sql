-- Movimientos con filtros y búsqueda, en el mismo viaje que ya traía el
-- contexto de cada fila (0021).
--
--   account_movements_direccion → (perfil, dirección, evento): "solo entradas"
--                                 o "solo salidas" recorren el índice en orden
--                                 y cortan al llenar la página.
--   account_movements_fecha     → (perfil, fecha): el mes de un resumen o de
--                                 una exportación sin leer toda la cuenta.
--
-- movimientos_de suma parámetros opcionales al final: quien la llama con los
-- tres de antes (perfil, cursor, límite) recibe exactamente lo mismo.
begin;

create index if not exists account_movements_direccion
  on public.account_movements (profile_id, direction, event_id desc);

create index if not exists account_movements_fecha
  on public.account_movements (profile_id, occurred_at);

drop function if exists public.movimientos_de(uuid, text, int);

create function public.movimientos_de(
  p_perfil uuid,
  p_antes text default null,
  p_limite int default 20,
  -- 'in' o 'out'; null = las dos.
  p_direccion text default null,
  -- true = solo lo del crédito: el préstamo, las cuotas y la garantía.
  p_credito boolean default false,
  -- Texto a buscar en el nombre de la otra persona, la nota o la cuenta.
  p_texto text default null,
  -- Monto exacto en stroops. Con texto, basta con que coincida uno de los dos.
  p_monto bigint default null,
  -- Rango de fechas [desde, hasta).
  p_desde timestamptz default null,
  p_hasta timestamptz default null
)
returns table (
  event_id text,
  direction text,
  counterparty text,
  amount_stroops bigint,
  tx_hash text,
  occurred_at timestamptz,
  envio_nombre text,
  envio_nota text,
  hay_envio boolean,
  es_apertura boolean,
  es_cuota boolean,
  garantia_tipo text
)
language sql stable security definer set search_path = public as $$
  select x.*
    from (
      select m.event_id, m.direction, m.counterparty, m.amount_stroops, m.tx_hash, m.occurred_at,
             e.nombre, e.note, e.tx_hash is not null,
             exists (select 1 from loans l where l.opened_tx_hash = m.tx_hash),
             exists (select 1 from payments p where p.tx_hash = m.tx_hash),
             (select g.type::text from collateral_events g where g.tx_hash = m.tx_hash limit 1)
        from account_movements m
        left join lateral (
          -- El envío de la persona en esa transacción y el nombre de la otra parte.
          select t.tx_hash, t.note,
                 coalesce(nullif(trim(o.full_name), ''), '@' || o.handle, 'Otra persona') as nombre
            from transfers t
            left join profiles o on o.id = case when t.sender_id = p_perfil then t.recipient_id else t.sender_id end
           where t.tx_hash = m.tx_hash and (t.sender_id = p_perfil or t.recipient_id = p_perfil)
           limit 1
        ) e on true
       where m.profile_id = p_perfil
         and (p_antes is null or m.event_id < p_antes)
         and (p_direccion is null or m.direction = p_direccion)
         and (p_desde is null or m.occurred_at >= p_desde)
         and (p_hasta is null or m.occurred_at < p_hasta)
         and (
           (p_texto is null and p_monto is null)
           -- strpos y no ilike: lo que escribe la persona nunca es un patrón.
           or (p_texto is not null and strpos(lower(concat_ws(' ', e.nombre, e.note, m.counterparty)), lower(p_texto)) > 0)
           or m.amount_stroops = p_monto
         )
    ) as x (event_id, direction, counterparty, amount_stroops, tx_hash, occurred_at,
            envio_nombre, envio_nota, hay_envio, es_apertura, es_cuota, garantia_tipo)
   where not p_credito or x.es_apertura or x.es_cuota or x.garantia_tipo is not null
   order by x.event_id desc
   -- Uno de más para saber si hay otra página. Nunca más de 101 filas.
   limit least(greatest(p_limite, 1), 100) + 1;
$$;

revoke all on function public.movimientos_de(uuid, text, int, text, boolean, text, bigint, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.movimientos_de(uuid, text, int, text, boolean, text, bigint, timestamptz, timestamptz)
  to service_role;

commit;
