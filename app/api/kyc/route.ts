// KYC con estructura SEP-12: campos + documentos (carnet y selfie).
// Los archivos van al bucket PRIVADO "kyc-docs" y la solicitud queda
// "pending" hasta que un operator la revise.
import { createHash } from "crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { errorJson, errorInterno } from "@/lib/seguridad/auth";
import { kycSchema } from "@/lib/seguridad/validation";
import { exigirCliente, manejar } from "@/lib/comun/api";
import { mensajeDeValidacion } from "@/lib/comun/validar";

const MAX_BYTES = 5 * 1024 * 1024;
/** Dos archivos de 5 MB más los campos: lo máximo que puede pesar un envío válido. */
const MAX_FORMULARIO = 2 * MAX_BYTES + 64 * 1024;
const TIPOS = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export const POST = manejar(async (req: Request) => {
  const user = await exigirCliente();
  // Solo se envía de nuevo si no hay una en revisión o ya aprobada.
  if (user.kycStatus === "pending") return errorJson("Tu identidad ya está en revisión", 409);
  if (user.kycStatus === "approved") return errorJson("Tu identidad ya fue verificada", 409);

  // formData() lee todo el cuerpo antes de poder mirar los archivos: se
  // rechaza antes por el largo declarado (los navegadores siempre lo envían).
  const largo = Number(req.headers.get("content-length") ?? "");
  if (!largo) return errorJson("Revisa el formulario: falta un dato o un archivo", 411);
  if (largo > MAX_FORMULARIO) return errorJson("Los archivos pesan demasiado: máximo 5 MB cada uno", 413);

  const form = await req.formData().catch(() => null);
  if (!form) return errorJson("Revisa el formulario: falta un dato o un archivo", 400);

  const parsed = kycSchema.safeParse({
    firstName: form.get("firstName"),
    lastName: form.get("lastName"),
    idNumber: form.get("idNumber"),
    birthDate: form.get("birthDate"),
  });
  if (!parsed.success) {
    return Response.json(
      { error: mensajeDeValidacion(parsed.error), detalles: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const archivos = { carnet: form.get("carnet"), selfie: form.get("selfie") };
  for (const [nombre, f] of Object.entries(archivos)) {
    if (!(f instanceof File) || f.size === 0) return errorJson(`Falta el archivo: ${nombre}`, 400);
    if (f.size > MAX_BYTES) return errorJson(`${nombre}: máximo 5 MB`, 400);
    if (!TIPOS.has(f.type)) return errorJson(`${nombre}: usa JPG, PNG, WEBP o PDF`, 400);
  }

  const db = supabaseAdmin();
  const paths: string[] = [];
  for (const [nombre, f] of Object.entries(archivos) as [string, File][]) {
    const ext = f.name.split(".").pop()?.toLowerCase() || "bin";
    const path = `${user.id}/${nombre}-${Date.now()}.${ext}`;
    const { error } = await db.storage
      .from("kyc-docs")
      .upload(path, Buffer.from(await f.arrayBuffer()), { contentType: f.type, upsert: false });
    if (error) return errorInterno(error, "No pudimos subir tus documentos. Intenta de nuevo");
    paths.push(path);
  }

  const d = parsed.data;
  const { error } = await db.from("kyc_submissions").insert({
    profile_id: user.id,
    status: "pending",
    sep12_fields: {
      type: "individual",
      first_name: d.firstName,
      last_name: d.lastName,
      id_type: "national_id",
      id_number: d.idNumber,
      id_country_code: "BOL",
      birth_date: d.birthDate,
      email_address: user.email,
    },
    document_paths: paths,
  });
  if (error) return errorInterno(error);

  // Huella del documento para detectar duplicados sin exponer el número.
  const hash = createHash("sha256").update(`BOL:${d.idNumber.toUpperCase()}`).digest("hex");
  await db.from("profiles").update({ document_hash: hash }).eq("id", user.id);

  return Response.json({ ok: true, status: "pending" });
});
