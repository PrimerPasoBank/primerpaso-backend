// Sesión del usuario con Supabase Auth.
//
// La identidad sale de la cookie de sesión (firma validada en el servidor). Los
// datos del perfil se leen con el cliente admin, solo para el propio
// usuario: así una política RLS mal configurada no deja a alguien sin panel.
import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { tokenBearer } from "@/lib/seguridad/cliente-http";
import { supabaseServidor } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ErrorApi } from "@/lib/comun/errores";
import type { Enums, Tables } from "@/lib/database.types";
import { medir } from "@/lib/comun/tiempos";
import { evaluarSesionStaff, exigeMfaStaff, type SesionAuth } from "@/lib/seguridad/politica-staff";

export type Rol = Enums<"user_role">;

export type Usuario = {
  id: string;
  email: string;
  fullName: string | null;
  /** @usuario para enviar y recibir dinero. Se elige una sola vez. */
  handle: string | null;
  /** Solo distingue al equipo; entre clientes no decide ningún permiso. */
  role: Rol;
  esStaff: boolean;
  estudiante: Tables<"student_profiles"> | null;
  kycStatus: Enums<"kyc_status"> | null;
  /** Motivo del último rechazo del KYC (lo escribe el operador). */
  kycMotivo: string | null;
  wallet: string | null;
  /** aal y métodos de ingreso de esta sesión (para las reglas del staff). */
  sesion: SesionAuth;
  /** Tiene un TOTP verificado en Supabase MFA. */
  mfaConfigurado: boolean;
  /** El equipo congeló la cuenta: no puede sacar dinero ni tomar deuda nueva. */
  congelada: boolean;
};

/**
 * Devuelve el usuario de la sesión actual, o null. La sesión llega en la
 * cookie (web) o en "Authorization: Bearer" (app móvil).
 *
 * El token se valida en el servidor con la clave pública del proyecto (ES256),
 * sin ir a Supabase Auth: ahorra una consulta de red en cada pantalla y cada
 * llamada a la API. Al equipo sí se lo confirma con Supabase en cada pedido,
 * para que desactivar a un operador surta efecto al instante y no cuando venza
 * su token (hasta 1 hora).
 */
export async function getSessionUser(): Promise<Usuario | null> {
  return medir("sesion", leerSesion);
}

async function leerSesion(): Promise<Usuario | null> {
  const supabase = await supabaseServidor();
  // La app móvil manda su token; la web, la cookie (getClaims sin argumento).
  const token = tokenBearer((await headers()).get("authorization")) ?? undefined;
  // Un token mal formado hace fallar la decodificación: es lo mismo que no tener sesión.
  const { data, error } = await supabase.auth.getClaims(token).catch((e: unknown) => ({ data: null, error: e }));
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  const id = claims.sub;

  const datos = await datosDeSesion(id);
  const { perfil } = datos;

  // Sin perfil confirmado no se sabe si es del equipo: mejor fallar que adivinar.
  const role: Rol = perfil?.role ?? "personal";
  const esStaff = role === "operator" || role === "admin";

  let mfaConfigurado = false;
  if (esStaff) {
    const {
      data: { user },
    } = await supabase.auth.getUser(token);
    if (!user || user.id !== id) return null;
    // Cuenta desactivada por un admin (ban de Supabase).
    const baneadoHasta = (user as { banned_until?: string }).banned_until;
    if (baneadoHasta && new Date(baneadoHasta) > new Date()) return null;
    mfaConfigurado = (user.factors ?? []).some((f) => f.factor_type === "totp" && f.status === "verified");
  }

  const metadatos = claims.user_metadata as { full_name?: string } | undefined;
  return {
    id,
    email: claims.email ?? "",
    fullName: perfil?.full_name ?? metadatos?.full_name ?? null,
    handle: perfil?.handle ?? null,
    role,
    esStaff,
    estudiante: datos.estudiante,
    kycStatus: datos.kyc?.status ?? null,
    kycMotivo: datos.kyc?.status === "rejected" ? (datos.kyc.rejection_reason ?? null) : null,
    wallet: datos.wallet,
    sesion: { aal: claims.aal ?? null, metodos: Array.isArray(claims.amr) ? (claims.amr as SesionAuth["metodos"]) : [] },
    mfaConfigurado,
    congelada: Boolean(perfil?.frozen_at),
  };
}

type DatosSesion = {
  perfil: { full_name: string | null; handle: string | null; role: Rol; frozen_at: string | null } | null;
  estudiante: Tables<"student_profiles"> | null;
  kyc: { status: Enums<"kyc_status">; rejection_reason: string | null } | null;
  wallet: string | null;
};

const SIN_CUENTA = () => new ErrorApi("No se pudo leer tu cuenta. Intenta de nuevo.", 503);

/**
 * Perfil, datos de estudiante, último KYC y wallet en un solo viaje a la base
 * (función sesion_de, migración 0020). Si la base todavía no tiene la función
 * (se despliega el código antes que la migración), se leen por partes.
 */
async function datosDeSesion(id: string): Promise<DatosSesion> {
  const { data, error } = await supabaseAdmin().rpc("sesion_de", { p_id: id });
  if (!error) return data as DatosSesion;
  if (error.code === "PGRST202") return datosPorPartes(id);
  // Sin perfil confirmado no se sabe si es del equipo: mejor fallar que adivinar.
  throw SIN_CUENTA();
}

async function datosPorPartes(id: string): Promise<DatosSesion> {
  const db = supabaseAdmin();
  const [perfil, estudiante, kyc, wallet] = await Promise.all([
    db.from("profiles").select("full_name, handle, role, frozen_at").eq("id", id).maybeSingle(),
    db.from("student_profiles").select("*").eq("profile_id", id).maybeSingle(),
    db.from("kyc_submissions").select("status, rejection_reason").eq("profile_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("wallets").select("address").eq("profile_id", id).eq("is_primary", true).limit(1).maybeSingle(),
  ]);
  if (perfil.error) throw SIN_CUENTA();
  return { perfil: perfil.data, estudiante: estudiante.data ?? null, kyc: kyc.data ?? null, wallet: wallet.data?.address ?? null };
}

/** Reglas del staff aplicadas a la sesión actual (ver lib/politica-staff). */
export function revisarSesionStaff(u: Usuario) {
  return evaluarSesionStaff({ esStaff: u.esStaff, sesion: u.sesion, exigirMfa: exigeMfaStaff(), ahora: Math.floor(Date.now() / 1000) });
}

/**
 * Siguiente paso pendiente del registro, o null si ya terminó. Primero el
 * @usuario y después la llave: la cuenta de dinero con passkey. La
 * universidad y la identidad se piden al usar Crédito, no para abrir la cuenta.
 */
export function pasoPendiente(u: Usuario): "usuario" | "llave" | null {
  if (u.esStaff) return null;
  if (!u.handle) return "usuario";
  return u.wallet ? null : "llave";
}

/**
 * Email sintético y determinístico para quien entra solo con wallet (login
 * social de Pollar, sin password): no es un correo real, nunca se envía nada
 * ahí, solo identifica la cuenta de Supabase Auth de forma única por dirección.
 */
function emailDeWallet(address: string): string {
  const hash = createHash("sha256").update(address).digest("hex").slice(0, 32);
  return `pollar-${hash}@wallet.primerpaso.local`;
}

/**
 * Abre sesión a partir de una wallet ya verificada por SEP-10 (la firmó
 * Pollar), sin contraseña: crea la cuenta si es la primera vez, o reabre
 * sesión si ya existía. Devuelve el id del perfil (= auth.users.id).
 */
export async function abrirSesionPorWallet(address: string, fullName?: string): Promise<string> {
  const email = emailDeWallet(address);
  const { data, error } = await supabaseAdmin().auth.admin.generateLink({
    type: "magiclink",
    email,
    options: fullName ? { data: { full_name: fullName } } : undefined,
  });
  if (error || !data.properties || !data.user) throw new Error(error?.message ?? "No se pudo abrir la sesión");

  const supabase = await supabaseServidor();
  const { error: errorVerificar } = await supabase.auth.verifyOtp({
    token_hash: data.properties.hashed_token,
    type: "magiclink",
  });
  if (errorVerificar) throw new Error(errorVerificar.message);
  return data.user.id;
}

/** Respuesta JSON de error estándar para las API routes. */
export function errorJson(mensaje: string, status: number) {
  return Response.json({ error: mensaje }, { status });
}

/** Error interno: el detalle queda en el registro y el usuario ve solo `mensaje`. */
export function errorInterno(detalle: unknown, mensaje = "Ocurrió un error. Intenta de nuevo en un momento") {
  console.error("[api]", detalle);
  return errorJson(mensaje, 500);
}
