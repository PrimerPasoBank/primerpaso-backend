-- Lector único de la red y eventos entre módulos.
--  - chain_cursors: hasta dónde leyó cada lector. Avanza solo después de guardar.
--  - eventos: lo que un módulo le avisa a otro (outbox). Se escribe en la misma
--    operación que el cambio y cada hecho entra una sola vez (clave única).
--  - Realtime: la web y la app reciben sus movimientos, envíos y avisos al
--    instante, sin preguntar cada pocos segundos. La RLS limita qué ve cada uno.
begin;

create table public.chain_cursors (
  name text primary key,
  cursor text,
  -- Último ledger leído: sirve para ver si el lector va atrasado.
  ledger bigint,
  updated_at timestamptz not null default now()
);

create table public.eventos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo ~ '^[a-z_]+$'),
  modulo text not null check (modulo ~ '^[a-z_]+$'),
  -- Identifica el hecho: repetirlo (un reintento del lector) no lo duplica.
  clave text not null unique,
  datos jsonb not null default '{}'::jsonb,
  creado timestamptz not null default now(),
  procesado timestamptz
);
create index eventos_pendientes on public.eventos (id) where procesado is null;

alter table public.chain_cursors enable row level security;
alter table public.eventos enable row level security;
revoke all on public.chain_cursors, public.eventos from anon, authenticated;
grant all on public.chain_cursors, public.eventos to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.account_movements, public.transfers, public.notifications;
  end if;
end $$;

commit;
