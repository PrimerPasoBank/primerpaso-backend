// Las tareas programadas llaman con Authorization: Bearer <CRON_SECRET>
// (Vercel Cron lo envía solo si CRON_SECRET está definido).
//
// Se comparan los resúmenes SHA-256 y no los textos: así la comparación
// tarda lo mismo aunque el largo no coincida y no deja adivinar el secreto
// por tiempos.
import { createHash, timingSafeEqual } from "node:crypto";

const resumen = (texto: string) => createHash("sha256").update(texto).digest();

export function cronAutorizado(req: Request, secreto = process.env.CRON_SECRET): boolean {
  if (!secreto) return false;
  const header = req.headers.get("authorization") ?? "";
  return timingSafeEqual(resumen(header), resumen(`Bearer ${secreto}`));
}
