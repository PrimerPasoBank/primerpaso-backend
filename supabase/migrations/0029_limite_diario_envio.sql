-- Límite de envío por persona en 24 horas (anti-fraude): si alguien roba una
-- sesión o engañan a una persona, no se puede vaciar la cuenta de golpe.
-- Lo cambia el admin en platform_settings y queda en la auditoría.
begin;

alter table public.platform_settings
  add column if not exists limite_diario_envio_usd numeric(12, 2) not null default 1000
    constraint platform_settings_limite_diario_check check (limite_diario_envio_usd between 1 and 1000000);

commit;
