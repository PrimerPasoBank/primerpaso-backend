-- Familia, fase 1: un grupo de hasta 5 personas que se piden dinero entre sí.
-- Una persona está en una sola familia a la vez. Entrar, salir y crear pasan
-- por funciones de la base para que dos pedidos a la vez no rompan las reglas
-- (dos familias para la misma persona, un sexto miembro, una familia sin dueño).
begin;

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.family_members (
  family_id uuid not null references public.families(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  status text not null default 'invited' check (status in ('invited', 'active')),
  invited_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  joined_at timestamptz,
  primary key (family_id, profile_id),
  constraint family_members_activo check ((status = 'active') = (joined_at is not null)),
  -- El dueño siempre es un miembro activo.
  constraint family_members_dueno_activo check (role = 'member' or status = 'active')
);
create unique index family_members_una_familia on public.family_members (profile_id) where status = 'active';
create unique index family_members_un_dueno on public.family_members (family_id) where role = 'owner';
create index family_members_invitaciones on public.family_members (profile_id, created_at desc) where status = 'invited';

-- Pedir dinero a alguien: un cobro con destinatario. Solo esa persona lo paga
-- y puede rechazarlo.
alter table public.payment_requests add column payer_id uuid references public.profiles(id);
alter table public.payment_requests drop constraint payment_requests_status_check;
alter table public.payment_requests add constraint payment_requests_status_check
  check (status in ('open', 'paid', 'cancelled', 'declined'));
alter table public.payment_requests add constraint payment_requests_dirigido
  check (payer_id is null or (payer_id <> collector_id and amount_stroops is not null));
create index payment_requests_pagador on public.payment_requests (payer_id, created_at desc) where payer_id is not null;

drop policy payment_requests_select on public.payment_requests;
create policy payment_requests_select on public.payment_requests for select to authenticated
  using (collector_id = auth.uid() or payer_id = auth.uid());

-- Crea la familia con su dueño. 'ya_en_otra' si la persona ya está en una.
create or replace function public.crear_familia(p_perfil uuid, p_nombre text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if exists (select 1 from family_members where profile_id = p_perfil and status = 'active') then
    raise exception 'ya_en_otra' using errcode = 'P0001';
  end if;
  insert into families (name, created_by) values (p_nombre, p_perfil) returning id into v_id;
  insert into family_members (family_id, profile_id, role, status, joined_at)
  values (v_id, p_perfil, 'owner', 'active', now());
  return v_id;
end $$;

-- Acepta una invitación. Devuelve 'ok', 'sin_invitacion', 'ya_en_otra' o 'llena'.
create or replace function public.aceptar_familia(p_familia uuid, p_perfil uuid, p_maximo int default 5) returns text
language plpgsql security definer set search_path = public as $$
begin
  -- Un pedido a la vez por familia: así no entra un sexto miembro.
  perform 1 from families where id = p_familia for update;
  if not found or not exists (
    select 1 from family_members where family_id = p_familia and profile_id = p_perfil and status = 'invited'
  ) then
    return 'sin_invitacion';
  end if;
  if exists (select 1 from family_members where profile_id = p_perfil and status = 'active') then
    return 'ya_en_otra';
  end if;
  if (select count(*) from family_members where family_id = p_familia and status = 'active') >= p_maximo then
    return 'llena';
  end if;
  update family_members set status = 'active', joined_at = now()
   where family_id = p_familia and profile_id = p_perfil;
  -- Las demás invitaciones ya no sirven: está en una familia.
  delete from family_members where profile_id = p_perfil and status = 'invited';
  return 'ok';
end $$;

-- Sale de la familia. Si era el dueño, pasa a serlo quien entró primero; si era
-- el último, la familia se borra. Devuelve 'ok' o 'no_es_miembro'.
create or replace function public.salir_de_familia(p_familia uuid, p_perfil uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_rol text; v_siguiente uuid;
begin
  perform 1 from families where id = p_familia for update;
  select role into v_rol from family_members
   where family_id = p_familia and profile_id = p_perfil and status = 'active';
  if v_rol is null then return 'no_es_miembro'; end if;
  delete from family_members where family_id = p_familia and profile_id = p_perfil;
  if v_rol = 'owner' then
    select profile_id into v_siguiente from family_members
     where family_id = p_familia and status = 'active' order by joined_at, profile_id limit 1;
    if v_siguiente is null then
      delete from families where id = p_familia;
    else
      update family_members set role = 'owner' where family_id = p_familia and profile_id = v_siguiente;
    end if;
  end if;
  return 'ok';
end $$;

revoke all on function public.crear_familia(uuid, text) from public, anon, authenticated;
revoke all on function public.aceptar_familia(uuid, uuid, int) from public, anon, authenticated;
revoke all on function public.salir_de_familia(uuid, uuid) from public, anon, authenticated;
grant execute on function public.crear_familia(uuid, text) to service_role;
grant execute on function public.aceptar_familia(uuid, uuid, int) to service_role;
grant execute on function public.salir_de_familia(uuid, uuid) to service_role;

-- Cada uno ve su familia y sus invitaciones. Todo lo escribe el servidor.
create or replace function public.es_de_mi_familia(p_familia uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from family_members where family_id = p_familia and profile_id = auth.uid());
$$;
revoke all on function public.es_de_mi_familia(uuid) from public, anon;
grant execute on function public.es_de_mi_familia(uuid) to authenticated;

alter table public.families enable row level security;
alter table public.family_members enable row level security;
create policy families_select on public.families for select to authenticated using (public.es_de_mi_familia(id));
create policy family_members_select on public.family_members for select to authenticated
  using (public.es_de_mi_familia(family_id));
revoke all on public.families, public.family_members from anon, authenticated;
grant select on public.families, public.family_members to authenticated;
grant all on public.families, public.family_members to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.family_members;
  end if;
end $$;

commit;
