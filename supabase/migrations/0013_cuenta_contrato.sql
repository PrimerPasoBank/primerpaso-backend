-- E3b · Cuenta de dinero con passkey (contrato de cuenta de OpenZeppelin).
-- Las wallets clásicas (G…) siguen igual; las nuevas son contratos (C…) cuya
-- única llave es la passkey de la persona.

alter table public.wallets
  add column kind text not null default 'clasica',
  add column credential_id text,
  add column public_key text;

alter table public.wallets
  add constraint wallets_kind_check check (kind in ('clasica', 'contrato')),
  -- Una cuenta de contrato siempre sabe con qué passkey se firma. Los "is not
  -- null" son necesarios: un check con NULL no falla.
  add constraint wallets_contrato_check check (
    kind = 'clasica'
    or (
      address is not null and address ~ '^C[A-Z2-7]{55}$'
      and credential_id is not null and credential_id ~ '^[A-Za-z0-9_-]+$'
      and length(credential_id) between 16 and 1366
      and public_key is not null and public_key ~ '^04[0-9a-f]+$' and length(public_key) = 130
    )
  );

create unique index wallets_credential_id_key on public.wallets (credential_id) where credential_id is not null;

-- Desafíos de WebAuthn: de un solo uso y con vencimiento. Se borran al usarse.
create table public.passkey_challenges (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  challenge text not null,
  purpose text not null,
  -- A qué se refiere la firma (por ejemplo, el id del envío).
  reference text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint passkey_challenges_challenge_key unique (challenge),
  constraint passkey_challenges_purpose_check check (purpose in ('crear_cuenta', 'firmar_envio', 'agregar_llave')),
  constraint passkey_challenges_vence_check check (expires_at > created_at)
);

create index passkey_challenges_profile_idx on public.passkey_challenges (profile_id, purpose);
create index passkey_challenges_expires_idx on public.passkey_challenges (expires_at);

-- Solo el servidor los usa.
alter table public.passkey_challenges enable row level security;
revoke all on public.passkey_challenges from anon, authenticated;
grant all on public.passkey_challenges to service_role;
