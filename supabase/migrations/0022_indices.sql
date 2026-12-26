-- Índices según las consultas reales de la API.
--
-- 1. Quita índices únicos repetidos: 0003 los creó encima de restricciones
--    UNIQUE que ya existían desde 0001. Cada escritura los mantenía dos veces
--    y ocupaban el doble en memoria. Solo se quitan si la restricción
--    equivalente existe, así una base armada de otra forma no pierde nada.
-- 2. Agrega los que faltan para que cada lista de la app lea por índice y no
--    recorra la tabla cuando haya millones de filas.
begin;

do $$
declare
  par text[];
begin
  foreach par slice 1 in array array[
    ['loans_onchain_unico', 'loans_loan_contract_id_onchain_loan_id_key'],
    ['installments_cuota_unica', 'installments_loan_id_number_key'],
    ['payments_tx_unico', 'payments_tx_hash_key'],
    ['collateral_events_tx_tipo_unico', 'collateral_events_tx_hash_type_key']
  ] loop
    if exists (select 1 from pg_constraint where conname = par[2]) then
      execute format('drop index if exists public.%I', par[1]);
    end if;
  end loop;
end $$;

-- Avisos: la lista va de lo nuevo a lo viejo y "marcar leídos" toca solo
-- los no leídos.
create index if not exists notifications_recientes on public.notifications (profile_id, created_at desc);
create index if not exists notifications_sin_leer on public.notifications (profile_id) where read_at is null;
drop index if exists public.idx_notifications_profile;

-- Auditoría: el panel lista lo último y el crédito busca por entidad.
create index if not exists audit_logs_recientes on public.audit_logs (created_at desc);
create index if not exists audit_logs_entidad on public.audit_logs (entity, entity_id, created_at desc);
create index if not exists audit_logs_actor on public.audit_logs (actor_id, created_at desc) where actor_id is not null;

-- Crédito: invitaciones y solicitudes por estudiante y por garante.
create index if not exists guarantor_invitations_estudiante on public.guarantor_invitations (student_id, created_at desc);
create index if not exists guarantor_invitations_garante on public.guarantor_invitations (guarantor_id) where guarantor_id is not null;
create index if not exists loan_applications_estudiante on public.loan_applications (student_id, created_at desc);
create index if not exists loan_applications_garante on public.loan_applications (guarantor_id) where guarantor_id is not null;
create index if not exists loan_applications_por_estado on public.loan_applications (status, created_at desc);

-- Envíos y cobros pendientes: los cierra el lector por vencimiento y la
-- operación los cuenta. Índices parciales: solo guardan lo que sigue abierto.
create index if not exists transfers_pendientes on public.transfers (expires_at) where status = 'pending';
create index if not exists payment_requests_abiertos on public.payment_requests (collector_id, expires_at) where status = 'open';

commit;
