// Cotización USD→Bs que se muestra junto al saldo. Es informativa: ningún
// envío, cobro ni crédito la usa para mover dinero.
import { z } from "zod";

export type Cotizacion = {
  /** Bolivianos por dólar, con 4 decimales y como texto para no perder precisión. */
  bobPorUsd: string;
  /** De dónde sale la cifra, para mostrarla junto al monto. */
  fuente: string;
  /** Cuándo la cambió el equipo por última vez (ISO). */
  actualizada: string;
};

/** La fila de platform_settings trae el numeric como número (PostgREST) o texto (pg). */
export function cotizacionDe(fila: { bob_por_usd: number | string; bob_fuente: string; bob_actualizado: string }): Cotizacion {
  return { bobPorUsd: Number(fila.bob_por_usd).toFixed(4), fuente: fila.bob_fuente, actualizada: fila.bob_actualizado };
}

/** Lo que el admin puede cambiar. Los límites son los mismos que el check de la base. */
export const cambioDeCotizacion = z.object({
  bobPorUsd: z.coerce
    .number()
    .min(1, "La cotización va de 1 a 100 Bs por dólar")
    .max(100, "La cotización va de 1 a 100 Bs por dólar")
    .refine((n) => Math.abs(n * 10_000 - Math.round(n * 10_000)) < 1e-6, "Usa hasta 4 decimales"),
  fuente: z.string().trim().min(3, "Escribe de dónde sale la cotización").max(120, "La fuente puede tener hasta 120 caracteres"),
});
export type CambioDeCotizacion = z.infer<typeof cambioDeCotizacion>;
