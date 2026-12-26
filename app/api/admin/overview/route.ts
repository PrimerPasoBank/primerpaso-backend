// Panel del admin: pool, ingresos y cartera.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { exigirUsuario, manejar } from "@/lib/comun/api";
import { LOAN_ID, aUsdc, poolDisponible } from "@/lib/cadena/soroban";
import { balanceUsdc } from "@/lib/cadena/stellar";

type Ingresos = { total: number; interes: number; originacion: number; recargos: number };
type Cartera = { activos: number; pagados: number; liquidados: number; capitalPrestado: number; saldoPorCobrar: number };

/** Los totales los calcula la base (resumen_cartera): no viajan todas las filas. */
async function resumen(): Promise<{ ingresos: Ingresos; cartera: Cartera }> {
  const db = supabaseAdmin();
  const { data, error } = await db.rpc("resumen_cartera", { p_contrato: LOAN_ID });
  if (!error) return data as { ingresos: Ingresos; cartera: Cartera };
  // Base sin la migración 0026 todavía: se suma aquí como antes.
  if (error.code !== "PGRST202") throw new Error(error.message);
  const [ingresos, prestamos] = await Promise.all([
    db.from("platform_revenue").select("type, amount_usd"),
    db.from("loans").select("status, principal, outstanding").eq("loan_contract_id", LOAN_ID),
  ]);
  const total = (tipo?: string) =>
    (ingresos.data ?? []).filter((r) => !tipo || r.type === tipo).reduce((s, r) => s + Number(r.amount_usd), 0);
  const cartera = prestamos.data ?? [];
  const activos = cartera.filter((l) => l.status === "active");
  return {
    ingresos: { total: total(), interes: total("interest"), originacion: total("origination"), recargos: total("late_fee") },
    cartera: {
      activos: activos.length,
      pagados: cartera.filter((l) => l.status === "repaid").length,
      liquidados: cartera.filter((l) => l.status === "liquidated").length,
      capitalPrestado: cartera.reduce((s, l) => s + Number(l.principal), 0),
      saldoPorCobrar: activos.reduce((s, l) => s + Number(l.outstanding), 0),
    },
  };
}

export const GET = manejar(async () => {
  await exigirUsuario(["admin"]);
  const db = supabaseAdmin();
  const treasury = process.env.TREASURY_ADDRESS ?? "";
  const [pool, saldo, balance, movimientos, ingresosMes, totales] = await Promise.all([
    poolDisponible(),
    treasury ? balanceUsdc(treasury) : Promise.resolve(BigInt(0)),
    db.from("v_pool_balance").select("available_usd").maybeSingle(),
    db.from("pool_movements").select("id, type, amount, tx_hash, note, created_at").order("created_at", { ascending: false }).limit(20),
    // Dos años por mes y tipo de ingreso.
    db.from("v_platform_revenue").select("*").order("month", { ascending: false }).limit(96),
    resumen(),
  ]);

  return Response.json({
    pool: {
      treasury,
      saldoTreasury: aUsdc(saldo),
      disponibleParaPrestar: aUsdc(pool),
      capitalDisponibleCache: Number(balance.data?.available_usd ?? 0),
    },
    ingresos: { ...totales.ingresos, porMes: ingresosMes.data ?? [] },
    cartera: totales.cartera,
    movimientos: movimientos.data ?? [],
  });
});
