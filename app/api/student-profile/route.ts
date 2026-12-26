// Datos universitarios del estudiante (student_profiles).
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSessionUser, errorJson, errorInterno } from "@/lib/seguridad/auth";
import { universidadSchema } from "@/lib/seguridad/validation";
import { manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";

export const POST = manejar(async (req: Request) => {
  const user = await getSessionUser();
  if (!user) return errorJson("No autenticado", 401);
  if (user.esStaff) return errorJson("Esta acción es solo para clientes", 403);

  const parsed = universidadSchema.safeParse(await leerJson(req));
  if (!parsed.success) {
    return Response.json(
      { error: "Datos inválidos", detalles: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  const d = parsed.data;
  const { error } = await supabaseAdmin()
    .from("student_profiles")
    .upsert(
      {
        profile_id: user.id,
        university_name: d.universityName,
        career: d.career,
        student_code: d.studentCode || null,
        semester: d.semester,
      },
      { onConflict: "profile_id" },
    );
  if (error) return errorInterno(error);
  return Response.json({ ok: true });
});
