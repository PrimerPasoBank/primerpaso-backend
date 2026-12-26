// Validación de entradas con un mensaje que la persona entiende.
//
// zod trae mensajes por defecto en inglés ("Invalid input", "Too small…") para
// los campos sin mensaje propio. Esos nunca llegan al cliente: se cambian por
// "Revisa <el campo>" con el nombre en español.
import type { z } from "zod";
import { ErrorApi } from "@/lib/comun/errores";

const CAMPOS: Record<string, string> = {
  monto: "el monto",
  handle: "el usuario",
  concepto: "el concepto",
  nota: "la nota",
  dias: "los días de vigencia",
  email: "el correo",
  guarantorEmail: "el correo del garante",
  password: "la contraseña",
  fullName: "tu nombre",
  nombre: "el nombre",
  code: "el código",
  codigo: "el código",
  amountUsd: "el monto",
  installments: "las cuotas",
  purpose: "el motivo",
  loanId: "el préstamo",
  applicationId: "la solicitud",
  motivo: "el motivo",
};

/** Mensajes por defecto de zod: los propios del proyecto están en español. */
const DE_ZOD = /^(Invalid|Too (small|big)|Expected|Unrecognized|Required)\b/;

export function mensajeDeValidacion(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Revisa los datos e intenta de nuevo";
  if (issue.message && !DE_ZOD.test(issue.message)) return issue.message;
  const campo = issue.path.map(String).find((p) => p in CAMPOS);
  return campo ? `Revisa ${CAMPOS[campo]}` : "Revisa los datos e intenta de nuevo";
}

/** Valida `datos` con `esquema` o lanza un 400 con un mensaje claro. */
export function validar<S extends z.ZodType>(esquema: S, datos: unknown): z.output<S> {
  const r = esquema.safeParse(datos);
  if (!r.success) throw new ErrorApi(mensajeDeValidacion(r.error), 400);
  return r.data;
}
