// Límite de intentos (ingreso, búsqueda de usuarios, preparar envíos): por
// defecto 10 por minuto por IP y por correo, en cada ruta. El contador vive detrás de la interfaz Limitador (hoy, Postgres).
//   AUTH_RATE_LIMIT=false     lo apaga (no recomendado)
//   AUTH_RATE_LIMIT_MAX=10    intentos por minuto
import "server-only";
import { limitador } from "@/lib/seguridad/limitador";
import { ipDe } from "@/lib/seguridad/peticion";
import { medir } from "@/lib/comun/tiempos";

export const MENSAJE_LIMITE = "Demasiados intentos. Espera un minuto e intenta de nuevo.";
const VENTANA_SEGUNDOS = 60;

const activo = () => process.env.AUTH_RATE_LIMIT !== "false";
function maximo(): number {
  const n = Number(process.env.AUTH_RATE_LIMIT_MAX ?? 10);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10;
}

/**
 * Suma un intento. Devuelve la respuesta 429 si se pasó del límite, o null.
 * `porMinuto` sube el tope de una ruta que se llama al escribir (sugerencias);
 * nunca baja del general.
 */
export async function limitarAuth(req: Request, ruta: string, email?: unknown, porMinuto?: number): Promise<Response | null> {
  if (!activo()) return null;
  const claves = [`${ruta}:ip:${ipDe(req)}`];
  if (typeof email === "string" && email.trim()) claves.push(`${ruta}:email:${email.trim().toLowerCase()}`);

  try {
    const dentro = await medir("limite", () => Promise.all(claves.map((c) => limitador().sumar(c, Math.max(maximo(), porMinuto ?? 0), VENTANA_SEGUNDOS))));
    if (dentro.includes(false)) {
      return Response.json({ error: MENSAJE_LIMITE }, { status: 429, headers: { "Retry-After": String(VENTANA_SEGUNDOS) } });
    }
  } catch (e) {
    // Si la base no responde no se bloquea el ingreso (Supabase Auth tiene su propio límite).
    console.error("[limite]", e);
  }
  return null;
}
