-- Cuenta única: @usuario para enviar y recibir, y rol "personal" por defecto.
-- Las cuentas "student" y "guarantor" siguen siendo válidas.
begin;

alter table public.profiles alter column role set default 'personal';

-- Siempre en minúsculas, así el índice único no distingue mayúsculas.
alter table public.profiles add column handle text;
alter table public.profiles
  add constraint profiles_handle_formato check (handle ~ '^[a-z][a-z0-9_]{2,19}$');
create unique index profiles_handle_key on public.profiles (handle);

-- El perfil identifica a quien recibe dinero: solo lo escribe el servidor. Antes
-- cualquiera podía cambiar su nombre desde el navegador y hacerse pasar por otro.
drop policy if exists profiles_update_own on public.profiles;
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;

commit;
