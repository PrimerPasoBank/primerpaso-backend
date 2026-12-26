-- Limpieza de datos que ya no sirven.
--
-- Con millones de personas estas tablas crecen sin parar aunque nadie vuelva
-- a leer sus filas viejas: los índices se agrandan, dejan de caber en
-- memoria y todo se vuelve más lento. Se borra por lotes (como mucho
-- p_lote filas por tabla en cada llamada) para no bloquear la tabla ni
-- generar un pico de escritura; el cron la llama una vez al día.
--
-- Qué se borra y por qué es seguro:
--   passkey_challenges     vencidos hace más de 1 día (ya no se pueden usar).
--   prepared_transactions  sin confirmar y vencidas hace más de 7 días (la red
--                          ya no acepta esas transacciones). Las confirmadas
--                          se quedan: el crédito lee su resultado.
--   auth_rate_limits       ventanas de más de 1 día (el límite es por minuto).
--   notifications          leídas hace más de 90 días.
--   eventos                procesados hace más de 30 días: el RPC de Stellar
--                          guarda solo unos 7 días, así que ningún reintento
--                          del lector puede volver a traerlos.
begin;

create index if not exists prepared_transactions_vencidas on public.prepared_transactions (expires_at) where confirmed_at is null;
create index if not exists auth_rate_limits_ventana on public.auth_rate_limits (window_start);
create index if not exists notifications_leidas on public.notifications (read_at) where read_at is not null;
create index if not exists eventos_procesados on public.eventos (procesado) where procesado is not null;

create or replace function public.limpiar_datos_viejos(p_lote int default 5000)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_lote int := least(greatest(coalesce(p_lote, 5000), 1), 50000);
  v_desafios int;
  v_preparadas int;
  v_intentos int;
  v_avisos int;
  v_eventos int;
begin
  delete from public.passkey_challenges where id in (
    select id from public.passkey_challenges where expires_at < now() - interval '1 day' limit v_lote);
  get diagnostics v_desafios = row_count;

  delete from public.prepared_transactions where tx_hash in (
    select tx_hash from public.prepared_transactions
     where confirmed_at is null and expires_at < now() - interval '7 days' limit v_lote);
  get diagnostics v_preparadas = row_count;

  delete from public.auth_rate_limits where key in (
    select key from public.auth_rate_limits where window_start < now() - interval '1 day' limit v_lote);
  get diagnostics v_intentos = row_count;

  delete from public.notifications where id in (
    select id from public.notifications
     where read_at is not null and read_at < now() - interval '90 days' limit v_lote);
  get diagnostics v_avisos = row_count;

  delete from public.eventos where id in (
    select id from public.eventos
     where procesado is not null and procesado < now() - interval '30 days' limit v_lote);
  get diagnostics v_eventos = row_count;

  return jsonb_build_object(
    'desafios', v_desafios, 'preparadas', v_preparadas, 'intentos', v_intentos,
    'avisos', v_avisos, 'eventos', v_eventos);
end;
$$;

revoke all on function public.limpiar_datos_viejos(int) from public, anon, authenticated;
grant execute on function public.limpiar_datos_viejos(int) to service_role;

commit;
