-- Enviar como en las apps conocidas: primero las personas a las que ya les
-- enviaste, y sugerencias de @usuario mientras se escribe.
--
--   transfers_recientes   → (remitente, destinatario, fecha) solo de envíos
--                           confirmados: agrupa por destinatario sin leer la tabla.
--   profiles_handle_prefijo → text_pattern_ops: "ana%" usa el índice con
--                           cualquier collation de la base.
-- Las dos funciones son solo para el servidor (service_role).
begin;

create index if not exists transfers_recientes
  on public.transfers (sender_id, recipient_id, created_at desc)
  where status = 'confirmed';

create index if not exists profiles_handle_prefijo
  on public.profiles (handle text_pattern_ops)
  where handle is not null;

-- Las últimas personas a las que p_remitente les envió, la más reciente primero.
create or replace function public.destinatarios_recientes(p_remitente uuid, p_limite int default 8)
returns table (id uuid, handle text, full_name text, ultimo timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.handle, p.full_name, r.ultimo
    from (
      select t.recipient_id, max(t.created_at) as ultimo
        from public.transfers t
       where t.sender_id = p_remitente and t.status = 'confirmed'
       group by t.recipient_id
    ) r
    join public.profiles p on p.id = r.recipient_id
   where p.handle is not null and p.role not in ('operator', 'admin')
   order by r.ultimo desc
   limit least(greatest(coalesce(p_limite, 8), 1), 20);
$$;

-- Clientes cuyo @usuario empieza con p_prefijo (ya normalizado: a-z, 0-9, _).
-- Con execute + format el prefijo llega como literal y el planner usa el índice.
create or replace function public.sugerir_usuarios(p_prefijo text, p_excluir uuid, p_limite int default 5)
returns table (id uuid, handle text, full_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_prefijo is null or p_prefijo !~ '^[a-z0-9_]{2,20}$' then
    return;
  end if;
  return query execute format(
    'select p.id, p.handle, p.full_name
       from public.profiles p
      where p.handle like %L
        and p.role not in (''operator'', ''admin'')
        and p.id is distinct from $1
      order by p.handle
      limit %s',
    replace(p_prefijo, '_', '\_') || '%',
    least(greatest(coalesce(p_limite, 5), 1), 10)
  ) using p_excluir;
end;
$$;

revoke all on function public.destinatarios_recientes(uuid, int) from public, anon, authenticated;
grant execute on function public.destinatarios_recientes(uuid, int) to service_role;
revoke all on function public.sugerir_usuarios(text, uuid, int) from public, anon, authenticated;
grant execute on function public.sugerir_usuarios(text, uuid, int) to service_role;

commit;
