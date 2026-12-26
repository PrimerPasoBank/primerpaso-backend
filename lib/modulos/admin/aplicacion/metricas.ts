// Métricas del neobanco para el equipo: el período elegido comparado con el
// anterior, la serie por día y en qué punto del alta están los clientes.
import "server-only";
import { ErrorApi } from "@/lib/comun/api";
import { supabaseLectura } from "@/lib/supabase/lectura";
import { diaAntes, serie, sumar, tasaDeCobro, variacion, type Dia, type Periodo } from "@/lib/modulos/admin/dominio/metricas";

/** Fecha de hoy en Bolivia ("2026-12-01"): los días de las métricas son de La Paz. */
export const hoyEnBolivia = (ahora: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(ahora);

const sinBase = () => new ErrorApi("No pudimos calcular las métricas. Intenta de nuevo", 503);

export async function metricas(dias: Periodo, ahora = new Date()) {
  const db = supabaseLectura();
  const hoy = hoyEnBolivia(ahora);
  // Se piden dos períodos para comparar; Bolivia es UTC-4 todo el año.
  const desde = `${diaAntes(hoy, dias * 2 - 1)}T04:00:00Z`;
  const [porDia, clientes] = await Promise.all([db.rpc("metricas_por_dia", { p_desde: desde }), db.rpc("metricas_clientes")]);
  if (porDia.error || clientes.error) throw sinBase();

  const filas: Dia[] = (porDia.data ?? []).map((f) => ({
    dia: f.dia,
    envios: f.envios,
    volumen: BigInt(f.volumen_stroops),
    cobrosCreados: f.cobros_creados,
    cobrosPagados: f.cobros_pagados,
    altas: f.altas,
  }));
  const actual = serie(filas, hoy, dias);
  const anterior = sumar(serie(filas, diaAntes(hoy, dias), dias));
  const t = sumar(actual);
  const c = clientes.data?.[0] ?? { clientes: 0, con_usuario: 0, con_passkey: 0, congeladas: 0 };

  return {
    dias,
    hasta: hoy,
    clientes: { total: c.clientes, conUsuario: c.con_usuario, conPasskey: c.con_passkey, congeladas: c.congeladas },
    periodo: {
      envios: t.envios,
      volumen: String(t.volumen),
      cobrosCreados: t.cobrosCreados,
      cobrosPagados: t.cobrosPagados,
      tasaDeCobro: tasaDeCobro(t),
      altas: t.altas,
      variacion: {
        envios: variacion(t.envios, anterior.envios),
        volumen: variacion(t.volumen, anterior.volumen),
        altas: variacion(t.altas, anterior.altas),
      },
    },
    serie: actual.map((d) => ({ ...d, volumen: String(d.volumen) })),
  };
}
