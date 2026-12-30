-- Cuántos cobros abiertos puede tener una persona a la vez. Antes era un
-- número fijo en el código (20); ahora lo cambia el admin y queda en la
-- auditoría. El tope de 200 evita que alguien llene la base de cobros.
begin;

alter table public.platform_settings
  add column if not exists maximo_cobros_abiertos integer not null default 20
    constraint platform_settings_maximo_cobros_check check (maximo_cobros_abiertos between 1 and 200);

commit;
