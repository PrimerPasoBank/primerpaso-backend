-- Atención a clientes: congelar una cuenta y buscar clientes.
--
-- Congelar no toca el dinero ni la red: la API deja de preparar envíos,
-- cobros y operaciones de crédito para esa persona hasta que el equipo la
-- descongele. Ver y recibir sigue funcionando. Quién y por qué queda aquí y
-- en audit_logs.
begin;

alter table public.profiles
  add column frozen_at timestamptz,
  add column frozen_reason text check (char_length(frozen_reason) between 3 and 300),
  add column frozen_by uuid references public.profiles(id),
  add constraint profiles_congelada check (
    (frozen_at is null and frozen_reason is null and frozen_by is null)
    or (frozen_at is not null and frozen_reason is not null and frozen_by is not null)
  );

-- Búsqueda para el equipo. El correo vive en auth.users: solo el servidor
-- (service_role) puede llamar a esta función.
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
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.handle, u.email::text, p.role, p.created_at, p.frozen_at, w.address
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.wallets w on w.profile_id = p.id and w.is_primary
   where case p_por
           when 'id' then p.id::text = p_valor
           when 'handle' then p.handle = p_valor
           when 'email' then lower(u.email) = p_valor
           when 'cuenta' then w.address = p_valor
           -- Nombre: también encuentra el @usuario con guion bajo en lugar de espacio.
           when 'nombre' then p.full_name ilike '%' || p_valor || '%'
                           or p.handle ilike '%' || replace(p_valor, ' ', '_') || '%'
           else false
         end
   order by p.created_at desc
   limit least(greatest(p_limite, 1), 50);
$$;

revoke all on function public.buscar_clientes(text, text, int) from public, anon, authenticated;
grant execute on function public.buscar_clientes(text, text, int) to service_role;

commit;
