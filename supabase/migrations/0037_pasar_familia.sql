-- El dueño elige a quién le deja la familia.
--
-- Antes, si salía el dueño, la administración pasaba sola a quien entró
-- primero. Ahora el dueño la pasa a propósito (pasar_administracion) y, si hay
-- más miembros, no puede salir sin hacerlo ('debe_pasar'). Si está solo, sale y
-- la familia se borra, como antes.
begin;

-- 'ok', 'no_es_dueno' o 'no_es_miembro' (el nuevo no está activo o es el mismo dueño).
create or replace function public.pasar_administracion(p_familia uuid, p_dueno uuid, p_nuevo uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from families where id = p_familia for update;
  perform 1 from family_members where family_id = p_familia and profile_id = p_dueno and role = 'owner';
  if not found then return 'no_es_dueno'; end if;
  perform 1 from family_members
   where family_id = p_familia and profile_id = p_nuevo and status = 'active' and p_nuevo <> p_dueno;
  if not found then return 'no_es_miembro'; end if;
  -- Primero deja de ser dueño: el índice único permite un solo dueño por familia.
  update family_members set role = 'member' where family_id = p_familia and profile_id = p_dueno;
  update family_members set role = 'owner' where family_id = p_familia and profile_id = p_nuevo;
  return 'ok';
end $$;

-- 'ok', 'no_es_miembro' o 'debe_pasar' (el dueño tiene más miembros).
create or replace function public.salir_de_familia(p_familia uuid, p_perfil uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_rol text;
begin
  perform 1 from families where id = p_familia for update;
  select role into v_rol from family_members
   where family_id = p_familia and profile_id = p_perfil and status = 'active';
  if v_rol is null then return 'no_es_miembro'; end if;
  if v_rol = 'owner' then
    perform 1 from family_members where family_id = p_familia and status = 'active' and profile_id <> p_perfil;
    if found then return 'debe_pasar'; end if;
    delete from families where id = p_familia;
    return 'ok';
  end if;
  delete from family_members where family_id = p_familia and profile_id = p_perfil;
  return 'ok';
end $$;

revoke all on function public.pasar_administracion(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.pasar_administracion(uuid, uuid, uuid) to service_role;

commit;
