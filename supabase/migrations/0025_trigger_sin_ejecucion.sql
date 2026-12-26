-- handle_new_user es security definer y solo debe correr como trigger al
-- crearse un usuario en auth.users. Postgres da EXECUTE a PUBLIC por defecto:
-- se quita, como en el resto de las funciones con privilegios. El trigger
-- sigue funcionando: Postgres no revisa EXECUTE al dispararlo.
revoke all on function public.handle_new_user() from public, anon, authenticated;
