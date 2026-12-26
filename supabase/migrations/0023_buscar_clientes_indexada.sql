-- Búsqueda de clientes con índice en cada tipo.
--
-- La versión de 0016 filtraba con un solo `case` en el where: Postgres no
-- puede elegir índice así y recorría profiles + auth.users enteras en cada
-- búsqueda. Ahora cada tipo es su propia consulta:
--   id, usuario, cuenta → igualdad sobre la llave o un índice único;
--   correo             → igualdad sobre auth.users.email (indexado); si no
--                        hay, se repite sin mayúsculas por correos viejos;
--   nombre             → trigramas (pg_trgm) con índices GIN, que sí sirven
--                        para ilike '%texto%'.
-- Misma firma, mismos resultados y mismos permisos que antes.
begin;

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create index if not exists profiles_nombre_trgm on public.profiles using gin (full_name extensions.gin_trgm_ops);
create index if not exists profiles_handle_trgm on public.profiles using gin (handle extensions.gin_trgm_ops);

create or replace function public.buscar_clientes(p_por text, p_valor text, p_limite int default 20)
returns table (
  id uuid,
  full_name text,
  handle text,
  email text,
  role public.user_role,
  created_at timestamptz,
  frozen_at timestamptz,
  wallet text
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_limite int := least(greatest(coalesce(p_limite, 20), 1), 50);
  v_id uuid;
begin
  if p_valor is null or p_valor = '' then
    return;
  end if;

  if p_por = 'id' then
    begin
      v_id := p_valor::uuid;
    exception when invalid_text_representation then
      return;
    end;
    return query
      select p.id, p.full_name, p.handle, u.email::text, p.role, p.created_at, p.frozen_at, w.address
        from public.profiles p
        join auth.users u on u.id = p.id
        left join public.wallets w on w.profile_id = p.id and w.is_primary
       where p.id = v_id;

  elsif p_por = 'handle' then
    return query
      select p.id, p.full_name, p.handle, u.email::text, p.role, p.created_at, p.frozen_at, w.address
        from public.profiles p
        join auth.users u on u.id = p.id
        left join public.wallets w on w.profile_id = p.id and w.is_primary
       where p.handle = p_valor;

  elsif p_por = 'cuenta' then
    return query
      select p.id, p.full_name, p.handle, u.email::text, p.role, p.created_at, p.frozen_at, w.address
        from public.wallets w
        join public.profiles p on p.id = w.profile_id
        join auth.users u on u.id = p.id
       where w.address = p_valor and w.is_primary;

  elsif p_por = 'email' then
    return query
      select p.id, p.full_name, p.handle, u.email::text, p.role, p.created_at, p.frozen_at, w.address
        from auth.users u
        join public.profiles p on p.id = u.id
        left join public.wallets w on w.profile_id = p.id and w.is_primary
       where u.email = p_valor;
    if not found then
      return query
        select p.id, p.full_name, p.handle, u.email::text, p.role, p.created_at, p.frozen_at, w.address
          from auth.users u
          join public.profiles p on p.id = u.id
          left join public.wallets w on w.profile_id = p.id and w.is_primary
         where lower(u.email) = p_valor
         order by p.created_at desc
         limit v_limite;
    end if;

  elsif p_por = 'nombre' then
    -- También encuentra el @usuario con guion bajo en lugar de espacio.
    return query
      select p.id, p.full_name, p.handle, u.email::text, p.role, p.created_at, p.frozen_at, w.address
        from public.profiles p
        join auth.users u on u.id = p.id
        left join public.wallets w on w.profile_id = p.id and w.is_primary
       where p.full_name ilike '%' || p_valor || '%'
          or p.handle ilike '%' || replace(p_valor, ' ', '_') || '%'
       order by p.created_at desc
       limit v_limite;
  end if;
end;
$$;

revoke all on function public.buscar_clientes(text, text, int) from public, anon, authenticated;
grant execute on function public.buscar_clientes(text, text, int) to service_role;

commit;
