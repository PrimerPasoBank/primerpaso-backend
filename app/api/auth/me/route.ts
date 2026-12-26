// Usuario de la sesión. Lo usa el frontend para decidir a qué pantalla va
// cada persona, incluidas las reglas del staff (12 h, sin Google, MFA).
import { getSessionUser, pasoPendiente, revisarSesionStaff } from "@/lib/seguridad/auth";
import { exigeMfaStaff } from "@/lib/seguridad/politica-staff";
import { manejar } from "@/lib/comun/api";

const SIN_CACHE = { "Cache-Control": "no-store" };

export const GET = manejar(async () => {
  const user = await getSessionUser();
  if (!user) return Response.json({ user: null }, { headers: SIN_CACHE });
  const revision = revisarSesionStaff(user);
  const staff = revision.ok ? { ok: true as const } : { ok: false as const, codigo: revision.codigo };
  return Response.json(
    { user: { ...user, pasoPendiente: pasoPendiente(user), staff, exigirMfa: exigeMfaStaff() } },
    { headers: SIN_CACHE },
  );
});
