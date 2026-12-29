-- Un movimiento por su id, con el mismo contexto que la lista y lo que pide el
-- detalle: el envío (para su código PP-…) y el @usuario de la otra persona.
-- El perfil va en la condición: un movimiento ajeno no existe (sin fila).
begin;

create or replace function public.movimiento_detalle(p_perfil uuid, p_evento text)
returns table (
  event_id text,
  direction text,
  counterparty text,
  amount_stroops bigint,
  tx_hash text,
  occurred_at timestamptz,
  envio_id uuid,
  envio_nombre text,
  envio_handle text,
  envio_nota text,
  hay_envio boolean,
  es_apertura boolean,
  es_cuota boolean,
  garantia_tipo text
)
language sql stable security definer set search_path = public as $$
  select m.event_id, m.direction, m.counterparty, m.amount_stroops, m.tx_hash, m.occurred_at,
         e.id, e.nombre, e.handle, e.note, e.id is not null,
         exists (select 1 from loans l where l.opened_tx_hash = m.tx_hash),
         exists (select 1 from payments p where p.tx_hash = m.tx_hash),
         (select g.type::text from collateral_events g where g.tx_hash = m.tx_hash limit 1)
    from account_movements m
    left join lateral (
      select t.id, t.note, o.handle,
             coalesce(nullif(trim(o.full_name), ''), '@' || o.handle, 'Otra persona') as nombre
        from transfers t
        left join profiles o on o.id = case when t.sender_id = p_perfil then t.recipient_id else t.sender_id end
       where t.tx_hash = m.tx_hash and (t.sender_id = p_perfil or t.recipient_id = p_perfil)
       limit 1
    ) e on true
   where m.profile_id = p_perfil and m.event_id = p_evento
   limit 1;
$$;

revoke all on function public.movimiento_detalle(uuid, text) from public, anon, authenticated;
grant execute on function public.movimiento_detalle(uuid, text) to service_role;

commit;
