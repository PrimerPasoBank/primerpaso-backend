// Quién hizo algo, para los avisos: el @usuario y el nombre, así el aviso dice
// "Ana Rojas te pidió…" y no solo "@ana". Los avisos viejos solo tienen el
// @usuario; la web usa el nombre cuando está.
import type { Usuario } from "@/lib/seguridad/auth";

export const nombreDe = (u: Pick<Usuario, "fullName">) => u.fullName?.trim() || null;

/** { por, nombre } para los avisos donde alguien actúa sobre otro. */
export const firma = (u: Pick<Usuario, "handle" | "fullName">) => ({ por: u.handle ?? null, nombre: nombreDe(u) });

/** { quien, nombre } para los avisos de alguien que entra o sale. */
export const quien = (u: Pick<Usuario, "handle" | "fullName">) => ({ quien: u.handle ?? null, nombre: nombreDe(u) });
