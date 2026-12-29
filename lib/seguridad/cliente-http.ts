// Cómo llega cada cliente a la API:
//  - La web, con la cookie de sesión de Supabase.
//  - La app móvil (u otro cliente), con "Authorization: Bearer <access_token>".
// Y qué orígenes del navegador pueden llamarla (CORS).
import "server-only";
import { ErrorApi } from "@/lib/comun/errores";

/** Las operaciones web que escriben cookies aceptan solo un origen de confianza. */
export function exigirOrigenWeb(req: Request): void {
  const origen = req.headers.get("origin");
  if (!origen || (origen !== new URL(req.url).origin && !origenesPermitidos().includes(origen))) {
    throw new ErrorApi("Origen no permitido", 403);
  }
}

/** El token Bearer del pedido, o null si no viene uno. */
export function tokenBearer(autorizacion: string | null): string | null {
  const m = autorizacion?.match(/^Bearer\s+([A-Za-z0-9._-]+)$/);
  return m ? m[1] : null;
}

/** Orígenes permitidos, de CORS_ORIGINS (separados por coma). */
export function origenesPermitidos(valor = process.env.CORS_ORIGINS ?? ""): string[] {
  return valor.split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean);
}

/** Cabeceras CORS para este origen; vacío si no está permitido. */
export function cabecerasCors(origen: string | null, permitidos: string[]): Record<string, string> {
  if (!origen || !permitidos.includes(origen)) return {};
  return {
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Cliente",
    // Lo que la web puede leer de una respuesta además de lo básico: el nombre
    // de un archivo descargado, si quedó recortado y los tiempos por fase.
    "Access-Control-Expose-Headers": "Content-Disposition, X-Filas, X-Recortado, Server-Timing",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

/** La app pide los tokens en la respuesta del ingreso con "X-Cliente: app". */
export const pideTokens = (req: Request) => req.headers.get("x-cliente") === "app";

type Sesion = { access_token: string; refresh_token: string; expires_at?: number } | null | undefined;

/**
 * Respuesta de un ingreso exitoso. La web recibe la sesión en la cookie; la
 * app, además, los tokens para guardarlos en el almacenamiento seguro del
 * teléfono y renovarlos con Supabase.
 */
export function respuestaDeIngreso(req: Request, sesion: Sesion): Response {
  if (!pideTokens(req) || !sesion) return Response.json({ ok: true });
  return Response.json(
    { ok: true, sesion: { access_token: sesion.access_token, refresh_token: sesion.refresh_token, expires_at: sesion.expires_at } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
