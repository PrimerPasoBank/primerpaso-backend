// Helpers comunes de las API routes.
import "server-only";
import { connection } from "next/server";
import { supabaseServidor } from "@/lib/supabase/server";
import { getSessionUser, revisarSesionStaff, type Rol, type Usuario } from "@/lib/seguridad/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Json } from "@/lib/database.types";
import { ErrorApi } from "@/lib/comun/errores";
import { conTiempos, serverTiming } from "@/lib/comun/tiempos";

export { ErrorApi };

/**
 * Usuario con sesión y, si se indica, con uno de los roles permitidos. Al
 * staff además le aplica sus reglas: MFA (si REQUIRE_STAFF_MFA=true), sesión
 * de 12 horas y nunca por Google.
 */
/** Sin sesión (nunca la hubo o venció): la persona solo tiene que volver a entrar. */
export const MENSAJE_SIN_SESION = "Tu sesión terminó. Ingresa de nuevo para continuar";

export async function exigirUsuario(roles?: Rol[]): Promise<Usuario> {
  const user = await getSessionUser();
  if (!user) throw new ErrorApi(MENSAJE_SIN_SESION, 401);
  const staff = revisarSesionStaff(user);
  if (!staff.ok) {
    if (staff.codigo === "MFA_REQUERIDO") throw new ErrorApi(staff.mensaje, 403, staff.codigo);
    await (await supabaseServidor()).auth.signOut({ scope: "local" });
    throw new ErrorApi(staff.mensaje, 401, staff.codigo);
  }
  if (roles && !roles.includes(user.role)) throw new ErrorApi("Tu usuario no tiene permiso para esto. Si crees que es un error, avísale al administrador", 403);
  return user;
}

/** Usuario con sesión que no es del equipo. El permiso fino sale de cada préstamo, pago o solicitud. */
export async function exigirCliente(): Promise<Usuario> {
  const user = await exigirUsuario();
  if (user.esStaff) throw new ErrorApi("Esto es para clientes. Entra con tu cuenta personal para usarlo", 403);
  return user;
}

export const MENSAJE_CONGELADA =
  "Tu cuenta está en revisión y por ahora no puede mover dinero. Escríbenos a soporte para resolverlo";

/**
 * Cliente que puede sacar dinero o tomar deuda nueva: su cuenta no está
 * congelada. Ver, recibir y pagar cuotas no lo exigen.
 */
export async function exigirClienteActivo(): Promise<Usuario> {
  const user = await exigirCliente();
  if (user.congelada) throw new ErrorApi(MENSAJE_CONGELADA, 423, "CUENTA_CONGELADA");
  return user;
}

/** Pone la cabecera Server-Timing; si la respuesta no se deja cambiar, la devuelve igual. */
function conCabeceraDeTiempos(res: Response, valor: string): Response {
  if (!valor) return res;
  try {
    res.headers.set("Server-Timing", valor);
    return res;
  } catch {
    const copia = new Response(res.body, res);
    copia.headers.set("Server-Timing", valor);
    return copia;
  }
}

/**
 * Envuelve un handler: convierte errores en respuestas JSON y agrega los
 * tiempos por fase (Server-Timing) para medir dónde se va cada pedido.
 */
export function manejar<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    // Siempre dinámica (sesión, cadena en vivo). Va fuera del try: durante el
    // build Next la usa para saltar el prerender y no debe atraparse.
    await connection();
    const inicio = performance.now();
    const { resultado, fases } = conTiempos(async () => {
      try {
        return await fn(...args);
      } catch (e) {
        // Solo ErrorApi lleva un mensaje para el usuario. Todo lo demás (la base,
        // la red, un bug) es interno: su texto puede mostrar tablas o columnas,
        // así que queda en el registro y se responde un mensaje genérico. Un
        // ErrorApi 500 también se trata como interno.
        const status = e instanceof ErrorApi ? e.status : 500;
        const interno = status === 500;
        const mensaje = interno ? "Ocurrió un error. Intenta de nuevo en un momento" : (e as ErrorApi).message;
        if (interno) console.error("[api]", e);
        const codigo = e instanceof ErrorApi ? e.codigo : undefined;
        return Response.json(codigo ? { error: mensaje, codigo } : { error: mensaje }, { status });
      }
    });
    const res = await resultado;
    return conCabeceraDeTiempos(res, serverTiming(fases, performance.now() - inicio));
  };
}

/** Registro de auditoría de acciones relevantes. */
export async function auditar(actorId: string | null, action: string, entity: string, entityId: string | null, data?: unknown) {
  await supabaseAdmin()
    .from("audit_logs")
    .insert({
      actor_id: actorId,
      action,
      entity,
      entity_id: entityId,
      data: (data ?? null) as Json,
    });
}

/** Registra el ingreso si la cuenta es de staff (operator o admin). */
export async function auditarIngresoStaff(userId: string, metodo: "password" | "codigo", ip: string) {
  const { data } = await supabaseAdmin().from("profiles").select("role").eq("id", userId).maybeSingle();
  if (data?.role === "operator" || data?.role === "admin") {
    await auditar(userId, "staff_login", "auth", userId, { metodo, ip, rol: data.role });
  }
}

/** Notificación para un usuario (se muestra en su panel). */
export async function notificar(profileId: string, type: string, payload: Record<string, unknown>) {
  await supabaseAdmin()
    .from("notifications")
    .insert({ profile_id: profileId, type, channel: "in_app", payload: payload as NonNullable<Json> });
}

/**
 * Duración de cada cuota en segundos. En producción, un mes (30 días); en
 * la demo de testnet se acorta con LOAN_PERIOD_SECONDS para ver vencimientos.
 */
export function periodoSegundos(): number {
  const v = Number(process.env.LOAN_PERIOD_SECONDS ?? 2_592_000);
  return Number.isFinite(v) && v >= 60 ? Math.floor(v) : 2_592_000;
}

export const linkTx = (hash?: string) => (hash ? `https://stellar.expert/explorer/${process.env.NEXT_PUBLIC_STELLAR_NETWORK === "PUBLIC" ? "public" : "testnet"}/tx/${hash}` : undefined);
