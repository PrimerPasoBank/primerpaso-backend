-- Estado indexado de las posiciones DeFindex y sus rescates.
begin;

alter type public.collateral_event_type add value if not exists 'claim_pending';
alter type public.collateral_event_type add value if not exists 'claim_paid';

alter table public.prepared_transactions
  drop constraint prepared_transactions_method_check;
alter table public.prepared_transactions
  add constraint prepared_transactions_method_check
  check (method in ('deposit_collateral', 'open_loan', 'repay', 'claim_collateral'));

create table public.yield_positions (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.loans(id) on delete cascade,
  loan_contract_id text not null,
  position_onchain_id bigint not null,
  depositor_address text not null,
  liquid_reserve_initial_usd numeric(20,7) not null default 0,
  liquid_reserve_usd numeric(20,7) not null default 0,
  invested_initial_usd numeric(20,7) not null default 0,
  shares_initial numeric(38,0) not null default 0,
  yield_accrued_usd numeric(20,7) not null default 0,
  yield_to_depositor_usd numeric(20,7) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint yield_positions_contract_position_key unique (loan_contract_id, position_onchain_id)
);

create table public.yield_claims (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.loans(id) on delete cascade,
  yield_position_id uuid not null references public.yield_positions(id) on delete cascade,
  loan_contract_id text not null,
  onchain_claim_id bigint not null,
  position_onchain_id bigint not null,
  depositor_address text not null,
  shares numeric(38,0) not null check (shares > 0),
  basis_usd numeric(20,7) not null check (basis_usd > 0),
  platform_share_bps integer not null check (platform_share_bps between 0 and 10000),
  status text not null default 'pending' check (status in ('pending', 'paid')),
  amount_out_usd numeric(20,7),
  realized_yield_usd numeric(20,7),
  platform_share_usd numeric(20,7),
  depositor_share_usd numeric(20,7),
  pending_tx_hash text,
  settled_tx_hash text,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  constraint yield_claims_contract_claim_key unique (loan_contract_id, onchain_claim_id)
);

create table public.yield_reserve_movements (
  id uuid primary key default gen_random_uuid(),
  yield_position_id uuid not null references public.yield_positions(id) on delete cascade,
  type text not null check (type in ('release', 'liquidation', 'return')),
  amount_usd numeric(20,7) not null check (amount_usd > 0),
  tx_hash text not null,
  event_index integer not null,
  created_at timestamptz not null default now(),
  constraint yield_reserve_movements_event_key unique (tx_hash, event_index)
);

create index yield_positions_loan on public.yield_positions(loan_id);
create index yield_claims_pending_depositor on public.yield_claims(depositor_address, created_at)
  where status = 'pending';
create index yield_reserve_movements_position on public.yield_reserve_movements(yield_position_id);
create unique index yield_claims_settled_tx_unique on public.yield_claims(settled_tx_hash)
  where settled_tx_hash is not null;

-- Toda escritura pasa por el indexador y las API del servidor (service_role).
-- No hay lecturas directas desde anon/authenticated: las rutas autorizan por
-- sesión y wallet antes de devolver el reclamo al depositante.
alter table public.yield_positions enable row level security;
alter table public.yield_claims enable row level security;
alter table public.yield_reserve_movements enable row level security;
revoke all on public.yield_positions, public.yield_claims, public.yield_reserve_movements from anon, authenticated;
grant all on public.yield_positions, public.yield_claims, public.yield_reserve_movements to service_role;

create or replace function public.yield_admin_summary()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'realizedUsdc', coalesce((select sum(yield_accrued) from public.loans), 0),
    'depositorUsdc', coalesce((select sum(yield_to_depositor) from public.loans), 0),
    'platformUsdc', coalesce((select sum(amount_usd) from public.platform_revenue where type = 'yield_share'), 0),
    'liquidReserveUsdc', coalesce((select sum(liquid_reserve_usd) from public.yield_positions), 0),
    'pendingCount', (select count(*) from public.yield_claims where status = 'pending'),
    'pendingBasisUsdc', coalesce((select sum(basis_usd) from public.yield_claims where status = 'pending'), 0),
    'pendingClaims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'claimId', c.onchain_claim_id,
        'loanId', l.onchain_loan_id,
        'basisUsd', c.basis_usd,
        'depositorAddress', c.depositor_address,
        'createdAt', c.created_at
      ) order by c.created_at desc)
      from public.yield_claims c
      join public.loans l on l.id = c.loan_id
      where c.status = 'pending'
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.yield_admin_summary() from public, anon, authenticated;
grant execute on function public.yield_admin_summary() to service_role;

commit;
