// Esquemas de validación (zod) para el registro y la autenticación.
import { z } from "zod";
import { validarHandle } from "@/lib/cuenta/usuario";
import { textoAStroops } from "@/lib/pagos/montos";

// "wallet.primerpaso.local" es un dominio reservado: lo usan cuentas internas
// creadas antes con un ingreso por wallet. Ningún registro puede usarlo.
const email = z
  .string()
  .trim()
  .toLowerCase()
  .email("Revisa tu correo: debe verse como nombre@ejemplo.com")
  .refine((e) => !e.endsWith("@wallet.primerpaso.local"), "Usa un correo propio");

/** Creación de cuenta. */
export const registroSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, "Escribe tu nombre completo")
    .max(120, "Nombre demasiado largo"),
  email,
  password: z
    .string()
    .min(8, "Tu contraseña necesita al menos 8 caracteres")
    .max(100, "Contraseña demasiado larga"),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Escribe tu contraseña"),
});

/** Pedir un código de ingreso por email (sin contraseña). */
export const pedirCodigoSchema = z.object({ email });

export const verificarCodigoSchema = z.object({
  email,
  code: z
    .string()
    .trim()
    .regex(/^\d{6,8}$/, "El código tiene 6 números. Revisa el último correo que te enviamos"),
});

/** @usuario, más el nombre si el login social no lo trajo. */
export const usuarioSchema = z.object({
  handle: z.string({ error: "Elige tu usuario" }).transform((texto, ctx) => {
    const v = validarHandle(texto);
    if (v.ok) return v.handle;
    ctx.addIssue({ code: "custom", message: v.error });
    return z.NEVER;
  }),
  fullName: z.string().trim().min(3, "Escribe tu nombre completo").max(120, "Nombre demasiado largo").optional(),
});

/** Envío de USDC. El monto llega como texto y sale en stroops. */
export const envioSchema = z.object({
  handle: z.string({ error: "Elige a quién enviar" }).transform((texto, ctx) => {
    const v = validarHandle(texto);
    if (v.ok) return v.handle;
    ctx.addIssue({ code: "custom", message: "No encontramos ese usuario. Revisa que esté bien escrito" });
    return z.NEVER;
  }),
  monto: z.string({ error: "Escribe el monto" }).transform((texto, ctx) => {
    try {
      return textoAStroops(texto);
    } catch (e) {
      ctx.addIssue({ code: "custom", message: (e as Error).message });
      return z.NEVER;
    }
  }),
  nota: z.string().trim().max(140, "La nota puede tener hasta 140 caracteres").optional(),
  clave: z.uuid("Vuelve a empezar el envío"),
});

/** Monto opcional: vacío o ausente significa "lo elige quien paga". */
const montoOpcional = z
  .string()
  .optional()
  .transform((texto, ctx) => {
    if (texto === undefined || !texto.trim()) return null;
    try {
      return textoAStroops(texto);
    } catch (e) {
      ctx.addIssue({ code: "custom", message: (e as Error).message });
      return z.NEVER;
    }
  });

/** Nuevo cobro. */
export const cobroSchema = z.object({
  monto: montoOpcional,
  concepto: z
    .string({ error: "Escribe el concepto" })
    .trim()
    .min(1, "Escribe el concepto")
    .max(140, "El concepto puede tener hasta 140 caracteres"),
  dias: z.coerce.number().int().min(1, "Elige entre 1 y 30 días").max(30, "Elige entre 1 y 30 días").optional(),
});

/** Pago de un cobro: el monto solo cuenta si el cobro no lo fija. */
export const pagoCobroSchema = z.object({
  monto: montoOpcional,
  clave: z.uuid("Vuelve a empezar el pago"),
});

/** @usuario de otra persona: si no es válido, no existe. */
const handleDeOtro = z.string({ error: "Escribe el @usuario" }).transform((texto, ctx) => {
  const v = validarHandle(texto.replace(/^@/, ""));
  if (v.ok) return v.handle;
  ctx.addIssue({ code: "custom", message: "No encontramos ese usuario. Revisa que esté bien escrito" });
  return z.NEVER;
});

/** Nueva familia. */
export const familiaSchema = z.object({
  nombre: z
    .string({ error: "Ponle un nombre a tu familia" })
    .trim()
    .min(1, "Ponle un nombre a tu familia")
    .max(40, "El nombre puede tener hasta 40 caracteres"),
});

/** Invitar a alguien a la familia. */
export const invitarFamiliaSchema = z.object({ handle: handleDeOtro });

/** Límite mensual de un miembro: un monto mayor a cero, o null para quitarlo. */
export const limiteMiembroSchema = z.object({
  limite: z.union(
    [
      z.null(),
      z.string().transform((texto, ctx) => {
        try {
          const stroops = textoAStroops(texto);
          if (stroops > 0n) return stroops;
          ctx.addIssue({ code: "custom", message: "El límite tiene que ser mayor a cero" });
        } catch (e) {
          ctx.addIssue({ code: "custom", message: (e as Error).message });
        }
        return z.NEVER;
      }),
    ],
    { error: "Escribe el límite en dólares, o quítalo" },
  ),
});

/** Pedir dinero a alguien de la familia: el monto es obligatorio. */
export const pedidoSchema = z.object({
  handle: handleDeOtro,
  monto: z.string({ error: "Escribe el monto" }).transform((texto, ctx) => {
    try {
      return textoAStroops(texto);
    } catch (e) {
      ctx.addIssue({ code: "custom", message: (e as Error).message });
      return z.NEVER;
    }
  }),
  concepto: z
    .string({ error: "Cuenta para qué es" })
    .trim()
    .min(1, "Cuenta para qué es")
    .max(140, "El concepto puede tener hasta 140 caracteres"),
  dias: z.coerce.number().int().min(1, "Elige entre 1 y 30 días").max(30, "Elige entre 1 y 30 días").optional(),
});

/** Datos universitarios del estudiante (student_profiles). */
export const universidadSchema = z.object({
  universityName: z.string().trim().min(2, "La universidad es obligatoria").max(160),
  career: z.string().trim().min(2, "La carrera es obligatoria").max(120),
  studentCode: z.string().trim().max(40).optional(),
  semester: z.coerce
    .number({ error: "El semestre es obligatorio" })
    .int()
    .min(1, "Semestre inválido")
    .max(14, "Semestre inválido"),
});

/** Campos SEP-12 que acompañan los documentos del KYC. */
export const kycSchema = z.object({
  firstName: z.string().trim().min(2, "El nombre es obligatorio").max(80),
  lastName: z.string().trim().min(2, "El apellido es obligatorio").max(80),
  idNumber: z.string().trim().min(4, "El carnet es obligatorio").max(30),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
});

export const invitacionSchema = z.object({
  guarantorEmail: email,
});

/** Solicitud de préstamo del estudiante. */
export const solicitudSchema = z.object({
  amountUsd: z.coerce.number({ error: "Monto inválido" }).positive("Monto inválido"),
  installments: z.coerce.number().int().min(1, "Mínimo 1 cuota"),
  purpose: z.enum(["tuition", "laptop", "course", "materials", "other"]),
  purposeDetail: z.string().trim().max(300).optional(),
  /** Garante elegido desde la familia. Sin él, se usa la invitación aceptada, si hay. */
  garanteId: z.uuid("Elige de nuevo a tu garante").optional(),
});

/** Decisión del operador sobre una solicitud o un KYC. */
export const revisionSchema = z.object({
  id: z.string().uuid("Identificador inválido"),
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(300).optional(),
});

/** Paso del flujo on-chain de un préstamo. */
export const pasoPrestamoSchema = z.object({
  applicationId: z.string().uuid("Identificador inválido"),
  step: z.enum(["deposit", "open"]),
  signedXdr: z.string().optional(),
});

/** Pago de una cuota. Sin montos: paga la próxima cuota completa. */
const MONTO_PAGO_MAXIMO = 100_000;

export const pagoSchema = z.object({
  loanId: z.coerce.number().int().positive(),
  // Montos propios (pago adelantado). El tope, muy por encima del crédito más
  // grande, frena un número absurdo antes de llegar a la red.
  principalUsd: z.coerce.number().min(0).max(MONTO_PAGO_MAXIMO, "Ese monto es más grande que cualquier crédito").optional(),
  interestUsd: z.coerce.number().min(0).max(MONTO_PAGO_MAXIMO, "Ese monto es más grande que cualquier crédito").optional(),
  signedXdr: z.string().optional(),
});

/** Parámetros globales que edita el admin (porcentajes en bps). */
export const parametrosSchema = z.object({
  max_ltv_bps: z.coerce.number().int().min(1).max(10_000),
  rate_bps: z.coerce.number().int().min(0).max(10_000),
  origination_fee_bps: z.coerce.number().int().min(0).max(9_999),
  late_fee_bps: z.coerce.number().int().min(0).max(10_000),
  yield_share_platform_bps: z.coerce.number().int().min(0).max(10_000),
  grace_seconds: z.coerce.number().int().min(0),
  min_amount_usd: z.coerce.number().positive(),
  max_amount_usd: z.coerce.number().positive(),
  max_installments: z.coerce.number().int().min(1).max(60),
});

/** Invitación de un operador (solo admin). */
export const invitarStaffSchema = z.object({
  email,
  fullName: z.string().trim().min(3, "El nombre es obligatorio").max(120),
});

/** Activar o desactivar un operador (solo admin). */
export const estadoStaffSchema = z.object({
  id: z.string().uuid("Identificador inválido"),
  activo: z.boolean(),
});
