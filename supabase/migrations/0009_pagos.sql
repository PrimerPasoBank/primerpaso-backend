-- Envíos de USDC entre clientes. El dinero se mueve en Stellar con la firma de
-- quien envía; esta tabla guarda contexto (nota, personas) y el hash que lo prueba.
begin;

create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id),
  recipient_id uuid not null references public.profiles(id),
  sender_address text not null,
  recipient_address text not null,
  amount_stroops bigint not null check (amount_stroops > 0),
  fee_stroops bigint not null default 0 check (fee_stroops >= 0),
  note text check (char_length(note) <= 140),
  -- La genera la pantalla una vez por envío: repetirla no crea otro pago.
  client_key uuid not null,
  -- Hash de la única transacción que puede cumplir este envío.
  tx_hash text not null unique,
  unsigned_xdr text not null,
  expires_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'failed')),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint transfers_clave_key unique (sender_id, client_key),
  constraint transfers_personas_distintas check (sender_id <> recipient_id and sender_address <> recipient_address),
  constraint transfers_confirmado check ((status = 'confirmed') = (confirmed_at is not null))
);
create index transfers_sender on public.transfers (sender_id, created_at desc);
create index transfers_recipient on public.transfers (recipient_id, created_at desc);

-- Cada quien lee lo suyo; quien recibe solo ve envíos confirmados. Escribe el servidor.
alter table public.transfers enable row level security;
create policy transfers_select on public.transfers for select to authenticated
  using (sender_id = auth.uid() or (recipient_id = auth.uid() and status = 'confirmed'));
revoke all on public.transfers from anon, authenticated;
grant select on public.transfers to authenticated;
grant all on public.transfers to service_role;

commit;
