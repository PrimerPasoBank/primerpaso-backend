-- Motivo opcional al rechazar un pedido de dinero ("Ya te pagué en efectivo").
-- Lo ve quien pidió. Solo un pedido rechazado lleva motivo.
begin;

alter table public.payment_requests add column decline_reason text;
alter table public.payment_requests add constraint payment_requests_motivo_largo
  check (decline_reason is null or char_length(decline_reason) between 1 and 140);
alter table public.payment_requests add constraint payment_requests_motivo_rechazo
  check (decline_reason is null or status = 'declined');

commit;
