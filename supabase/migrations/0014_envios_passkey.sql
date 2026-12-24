-- E3b · Envíos desde cuentas con passkey. En lugar de una transacción entera
-- firmada por la persona, el servidor guarda la función y la autorización que
-- firma la passkey. El hash se conoce recién al enviar.

alter table public.transfers
  alter column tx_hash drop not null,
  alter column unsigned_xdr drop not null,
  add column func_xdr text,
  add column auth_xdr text,
  -- La red acepta cada nonce una sola vez: es lo que impide pagar dos veces.
  add column auth_nonce text,
  -- Ledger hasta el que vale la firma.
  add column auth_expiration_ledger bigint;

alter table public.transfers
  -- O es un envío clásico (transacción firmada) o uno con passkey, nunca mezcla.
  add constraint transfers_forma_check check (
    (unsigned_xdr is not null and tx_hash is not null and func_xdr is null and auth_xdr is null and auth_nonce is null)
    or (
      unsigned_xdr is null
      and func_xdr is not null and auth_xdr is not null
      and auth_nonce is not null and auth_expiration_ledger is not null and auth_expiration_ledger > 0
    )
  ),
  -- Un envío confirmado siempre tiene su transacción en la red.
  add constraint transfers_confirmado_hash check (status <> 'confirmed' or tx_hash is not null);

-- tx_hash ya es único (y admite varios null mientras no se envían).
create unique index transfers_auth_nonce_key on public.transfers (sender_address, auth_nonce) where auth_nonce is not null;
