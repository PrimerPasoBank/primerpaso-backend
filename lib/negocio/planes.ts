// Planes del cliente (docs/modelo-negocio.md, sección 3.1). Sin red ni base.
//
// El plan Familia cuesta US$2,99 al mes para hasta 5 personas y es gratis
// hasta terminar el piloto. Se empieza a cobrar solo si el 30% de las familias
// lo usa cada mes: antes no está demostrado que valga lo que cuesta.
import type { Plan } from "@/lib/negocio/tarifas";

export const PLAN_FAMILIA = {
  /** Precio en centavos de dólar. */
  centavos: 299,
  personas: 5,
  /** Porcentaje de familias que deben usarlo en el mes para empezar a cobrar. */
  umbralDeUso: 30,
  /** Con menos familias, el porcentaje no dice nada. */
  minimoDeFamilias: 10,
} as const;

/** Estamos en el piloto: el plan Familia todavía no se cobra. */
export const EN_PILOTO = true;

/** Quien está activo en una familia tiene el plan Familia. */
export const planDe = (p: { enFamilia: boolean }): Plan => (p.enFamilia ? "familia" : "gratis");

/** Lo que se cobra al mes por el plan, en centavos. */
export const cobroMensual = (plan: Plan, o: { piloto: boolean }): number => (plan === "familia" && !o.piloto ? PLAN_FAMILIA.centavos : 0);

export type UsoFamilias = { familias: number; activas: number };

/** Porcentaje de familias con movimiento en el mes, con un decimal. */
export const usoDelMes = ({ familias, activas }: UsoFamilias): number => (familias ? Math.round((activas / familias) * 1000) / 10 : 0);

export const listoParaCobrar = (u: UsoFamilias): boolean =>
  u.familias >= PLAN_FAMILIA.minimoDeFamilias && usoDelMes(u) >= PLAN_FAMILIA.umbralDeUso;
