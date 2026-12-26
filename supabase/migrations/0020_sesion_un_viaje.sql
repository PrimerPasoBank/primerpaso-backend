-- La sesión en un solo viaje a la base. Antes, cada pedido hacía cuatro
-- consultas (perfil, datos de estudiante, último KYC y wallet): cuatro
-- conexiones del pool por pedido. Con millones de personas eso agota las
-- conexiones antes que la CPU. Esta función devuelve todo junto, leyendo con
-- índices.
begin;

-- El último KYC de cada persona sin ordenar toda su historia.
create index if not exists kyc_submissions_ultimo on public.kyc_submissions (profile_id, created_at desc);
-- La wallet principal de cada persona.
create index if not exists wallets_principal on public.wallets (profile_id) where is_primary;

create or replace function public.sesion_de(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'perfil', (select jsonb_build_object('full_name', p.full_name, 'handle', p.handle, 'role', p.role, 'frozen_at', p.frozen_at)
                 from profiles p where p.id = p_id),
    'estudiante', (select to_jsonb(s) from student_profiles s where s.profile_id = p_id),
    'kyc', (select jsonb_build_object('status', k.status, 'rejection_reason', k.rejection_reason)
              from kyc_submissions k where k.profile_id = p_id order by k.created_at desc limit 1),
    'wallet', (select w.address from wallets w where w.profile_id = p_id and w.is_primary limit 1)
  );
$$;

-- Solo el servidor: devuelve datos de cualquier persona por su id.
revoke all on function public.sesion_de(uuid) from public, anon, authenticated;
grant execute on function public.sesion_de(uuid) to service_role;

commit;
