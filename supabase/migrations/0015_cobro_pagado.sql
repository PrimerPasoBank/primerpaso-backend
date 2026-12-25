-- Un cobro queda pagado cuando se confirma el primer envío asociado a él. Lo
-- cierra la base, no la API: así da igual si el envío lo confirma quien paga,
-- el lector o un reintento, y dos confirmaciones a la vez no lo pisan.
begin;

create or replace function public.cerrar_cobro_pagado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' and new.payment_request_id is not null then
    -- Solo si sigue abierto: un segundo pago llega igual, pero no cambia el cobro.
    -- Un cobro vencido que se paga igual queda pagado: el dinero ya llegó.
    update public.payment_requests
       set status = 'paid', transfer_id = new.id, paid_at = coalesce(new.confirmed_at, now())
     where id = new.payment_request_id and status = 'open';
  end if;
  return new;
end $$;

revoke all on function public.cerrar_cobro_pagado() from public, anon, authenticated;

create trigger transfers_cierra_cobro
  after update of status on public.transfers
  for each row execute function public.cerrar_cobro_pagado();

commit;
