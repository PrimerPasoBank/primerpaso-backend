-- Una página de movimientos con su contexto (quién envió, nota, si fue un
-- préstamo, una cuota o garantía) en un solo viaje. Antes eran dos viajes en
-- fila: las filas y después cuatro consultas de contexto (cinco conexiones).
begin;

-- Saber si un movimiento abrió un préstamo sin recorrer toda la tabla.
create index if not exists loans_apertura on public.loans (opened_tx_hash) where opened_tx_hash is not null;

create or replace function public.movimientos_de(p_perfil uuid, p_antes text default null, p_limite int default 20)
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
  select m.event_id, m.direction, m.counterparty, m.amount_stroops, m.tx_hash, m.occurred_at,
         e.nombre, e.note, e.tx_hash is not null,
         exists (select 1 from loans l where l.opened_tx_hash = m.tx_hash),
         exists (select 1 from payments p where p.tx_hash = m.tx_hash),
         (select g.type::text from collateral_events g where g.tx_hash = m.tx_hash limit 1)
    from (
      select a.* from account_movements a
       where a.profile_id = p_perfil and (p_antes is null or a.event_id < p_antes)
       order by a.event_id desc
       -- Uno de más para saber si hay otra página. Nunca más de 101 filas.
       limit least(greatest(p_limite, 1), 100) + 1
    ) m
    left join lateral (
      -- El envío de la persona en esa transacción y el nombre de la otra parte.
      select t.tx_hash, t.note,
             coalesce(nullif(trim(o.full_name), ''), '@' || o.handle, 'Otra persona') as nombre
        from transfers t
        left join profiles o on o.id = case when t.sender_id = p_perfil then t.recipient_id else t.sender_id end
       where t.tx_hash = m.tx_hash and (t.sender_id = p_perfil or t.recipient_id = p_perfil)
       limit 1
    ) e on true
   order by m.event_id desc;
$$;

revoke all on function public.movimientos_de(uuid, text, int) from public, anon, authenticated;
grant execute on function public.movimientos_de(uuid, text, int) to service_role;

commit;
