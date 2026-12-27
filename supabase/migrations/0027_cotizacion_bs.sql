-- Cotización USD→Bs para mostrar el saldo aproximado en bolivianos.
--
-- Es solo informativa: ningún movimiento usa esta cifra. La cambia el admin
-- desde el panel (queda en audit_logs) y lleva su fuente, porque en Bolivia
-- conviven la cotización oficial y la del mercado.
begin;

alter table public.platform_settings
  add column if not exists bob_por_usd numeric(10,4) not null default 6.96,
  add column if not exists bob_fuente text not null default 'Tipo de cambio oficial del Banco Central de Bolivia',
  add column if not exists bob_actualizado timestamptz not null default now();

alter table public.platform_settings
  drop constraint if exists platform_settings_bob_por_usd_check,
  add constraint platform_settings_bob_por_usd_check check (bob_por_usd between 1 and 100),
  drop constraint if exists platform_settings_bob_fuente_check,
  add constraint platform_settings_bob_fuente_check check (char_length(bob_fuente) between 3 and 120);

commit;
