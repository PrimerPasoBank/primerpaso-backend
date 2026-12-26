-- Crédito en la app (E6): el garante puede venir de una invitación con código o
-- de la familia. Queda registrado en la solicitud para saber de dónde salió
-- cada respaldo (y medir cuánto ayuda la familia).
begin;

alter table public.loan_applications add column guarantor_source text
  check (guarantor_source in ('invitation', 'family'));

-- Las solicitudes que ya tenían garante lo obtuvieron por invitación.
update public.loan_applications set guarantor_source = 'invitation'
 where guarantor_id is not null and guarantor_source is null;

alter table public.loan_applications add constraint loan_applications_origen_garante
  check ((guarantor_id is null) = (guarantor_source is null));

-- La próxima cuota de cada préstamo: la primera sin pagar.
create index if not exists installments_sin_pagar on public.installments (loan_id, due_at) where paid_at is null;

commit;
