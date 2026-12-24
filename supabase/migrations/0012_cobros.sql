-- Cobros: una persona pide un monto (o deja que quien paga lo elija) con un
-- concepto, y comparte un QR o un enlace. Se paga con el motor de envíos: el
-- envío queda asociado al cobro y el primero que se confirma lo cierra.
begin;

create table public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  -- Va en el enlace y en el QR: corto, sin datos personales y difícil de adivinar.
  code text not null unique check (code ~ '^[A-Za-z0-9]{10}$'),
  collector_id uuid not null references public.profiles(id),
  -- Null: quien paga elige cuánto.
  amount_stroops bigint check (amount_stroops > 0),
  concept text not null check (char_length(concept) between 1 and 140),
  expires_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'paid', 'cancelled')),
  transfer_id uuid references public.transfers(id),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  constraint payment_requests_vence_despues check (expires_at > created_at),
  constraint payment_requests_pagado check ((status = 'paid') = (transfer_id is not null and paid_at is not null))
);
create index payment_requests_cobrador on public.payment_requests (collector_id, created_at desc);

-- Un envío puede pagar un cobro. Si dos personas pagan a la vez, el segundo
-- envío queda igual, asociado al cobro, y se ve como un pago más: no se pierde.
alter table public.transfers add column payment_request_id uuid references public.payment_requests(id);
create index transfers_cobro on public.transfers (payment_request_id) where payment_request_id is not null;

-- Quien cobra ve sus cobros. Quien paga los abre por su código desde el servidor.
alter table public.payment_requests enable row level security;
create policy payment_requests_select on public.payment_requests for select to authenticated
  using (collector_id = auth.uid());
revoke all on public.payment_requests from anon, authenticated;
grant select on public.payment_requests to authenticated;
grant all on public.payment_requests to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.payment_requests;
  end if;
end $$;

commit;
