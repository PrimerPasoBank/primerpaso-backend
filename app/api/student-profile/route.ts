// Datos universitarios del estudiante (student_profiles).
import { supabaseAdmin } from "@/lib/supabase/admin";
import { errorInterno } from "@/lib/seguridad/auth";
import { universidadSchema } from "@/lib/seguridad/validation";
import { exigirCliente, manejar } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();

  const parsed = universidadSchema.safeParse(await leerJson(req));
  if (!parsed.success) {
    return Response.json(
      { error: mensajeDeValidacion(parsed.error), detalles: parsed.error.flatten().fieldErrors },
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
