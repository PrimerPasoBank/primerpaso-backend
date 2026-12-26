// Invitaciones de garante: el estudiante invita por email y comparte el
// código; el garante lo escribe en Crédito → Respaldos (POST /api/invitations/accept).
import { supabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, errorInterno } from "@/lib/seguridad/auth";
import { invitacionSchema } from "@/lib/seguridad/validation";
import { exigirCliente, manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";

export const GET = manejar(async () => {
  const user = await exigirCliente();
  const { data, error } = await supabaseAdmin()
    .from("guarantor_invitations")
    .select("code, guarantor_email, status, expires_at, created_at, guarantor:profiles!guarantor_invitations_guarantor_id_fkey(full_name)")
    .eq("student_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) return errorInterno(error);
  return Response.json({ invitaciones: data });
});

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();

  const parsed = invitacionSchema.safeParse(await leerJson(req));
  if (!parsed.success) return errorJson("Revisa el correo de tu garante: debe verse como nombre@ejemplo.com", 400);
  if (parsed.data.guarantorEmail === user.email) return errorJson("No puedes ser tu propio garante", 400);

  const { data, error } = await supabaseAdmin()
    .from("guarantor_invitations")
    .insert({ student_id: user.id, guarantor_email: parsed.data.guarantorEmail })
    .select("code, expires_at")
    .single();
  if (error) return errorInterno(error);
  return Response.json({ ok: true, ...data });
});
