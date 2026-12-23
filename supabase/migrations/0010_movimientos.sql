-- Movimientos de USDC de cada cuenta, leídos de Stellar. Incluye lo que llega
-- desde fuera de la app. El RPC solo conserva unos días: aquí queda la copia.
begin;

create table public.account_movements (
  -- Identificador del evento en la red: importar dos veces no duplica, y su
  -- orden es el orden en que ocurrieron.
  event_id text not null,
  address text not null,
  profile_id uuid not null references public.profiles(id),
  direction text not null check (direction in ('in', 'out')),
  -- Null cuando el emisor crea el USDC (dinero de prueba).
  counterparty text,
  amount_stroops bigint not null check (amount_stroops > 0),
  tx_hash text not null,
  occurred_at timestamptz not null,
  primary key (event_id, address)
);
create index account_movements_perfil on public.account_movements (profile_id, event_id desc);
create index account_movements_tx on public.account_movements (tx_hash);

-- Hasta dónde se leyó la red para esta cuenta.
alter table public.wallets add column movements_cursor text;

alter table public.account_movements enable row level security;
create policy account_movements_select on public.account_movements for select to authenticated
  using (profile_id = auth.uid());
revoke all on public.account_movements from anon, authenticated;
grant select on public.account_movements to authenticated;
grant all on public.account_movements to service_role;

commit;
