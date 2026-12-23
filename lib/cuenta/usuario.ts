// Reglas del @usuario: con él se envía y se recibe dinero, así que debe ser
// fácil de dictar y difícil de confundir con el equipo.

/** Nombres que usaría alguien para hacerse pasar por el equipo. */
const RESERVADOS = new Set([
  "admin", "administrador", "administracion", "ayuda", "banco", "circle", "equipo", "help", "moderador", "oficial",
  "operador", "pagos", "pollar", "root", "seguridad", "sistema", "soporte", "staff", "stellar", "support", "usdc",
]);
const MARCAS = ["primerpaso"];

const PARECIDOS: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t" };
const sinParecidos = (t: string) => t.replace(/[013457]/g, (d) => PARECIDOS[d]);

/** Minúsculas, sin espacios alrededor y sin la @ inicial. */
export function normalizarHandle(texto: string): string {
  return texto.trim().replace(/^@/, "").toLowerCase();
}

function reservado(handle: string): boolean {
  const junto = sinParecidos(handle.replace(/_/g, ""));
  if (MARCAS.some((m) => junto.includes(m))) return true;
  return [handle.replace(/_/g, ""), ...handle.split("_")].some(
    (parte) => RESERVADOS.has(sinParecidos(parte)) || RESERVADOS.has(sinParecidos(parte.replace(/\d+$/, ""))),
  );
}

/** El mismo formato lo exige la base (profiles_handle_formato). */
export function validarHandle(texto: string): { ok: true; handle: string } | { ok: false; error: string } {
  const handle = normalizarHandle(texto);
  if (handle.length < 3) return { ok: false, error: "Usa al menos 3 caracteres" };
  if (handle.length > 20) return { ok: false, error: "Usa 20 caracteres como máximo" };
  if (!/^[a-z]/.test(handle)) return { ok: false, error: "Empieza con una letra" };
  if (!/^[a-z0-9_]+$/.test(handle)) return { ok: false, error: "Usa solo letras sin tilde, números y guion bajo" };
  if (reservado(handle)) return { ok: false, error: "Ese usuario está reservado. Elige otro" };
  return { ok: true, handle };
}

/** Propuesta a partir del nombre ("María José Quispe" → "maria_jose"), o vacío. */
export function sugerirHandle(nombre: string | null): string {
  const base = (nombre ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
    .slice(0, 2)
    .join("_")
    .slice(0, 20)
    .replace(/_$/, "");
  const v = validarHandle(base);
  return v.ok ? v.handle : "";
}
