import { Networks } from "@stellar/stellar-sdk";
import { ErrorApi, exigirUsuario, manejar } from "@/lib/comun/api";
import { leerEstadoDeFindex } from "@/lib/cadena/defindex";
import { leerBovedaDeRendimiento } from "@/lib/cadena/soroban";
import { USDC_CONTRACT_ID, NETWORK_PASSPHRASE } from "@/lib/cadena/stellar";
import { supabaseAdmin } from "@/lib/supabase/admin";

const cabecerasSinCache = { "Cache-Control": "no-store, max-age=0" };
const esContrato = (direccion: string) => /^C[A-Z2-7]{55}$/.test(direccion);

type ResumenRendimiento = {
  realizedUsdc: number;
  depositorUsdc: number;
  platformUsdc: number;
  liquidReserveUsdc: number;
  pendingCount: number;
  pendingBasisUsdc: number;
  pendingClaims: { claimId: number; loanId: number; basisUsd: number; depositorAddress: string; createdAt: string }[];
};

export const GET = manejar(async () => {
  await exigirUsuario(["admin"]);
  const { data: resumenNativo, error: errorResumen } = await supabaseAdmin().rpc("yield_admin_summary");
  if (errorResumen) throw new ErrorApi("No se pudo leer la contabilidad de rendimiento; aplica la migración 0006.", 503);
  const resumen = resumenNativo as ResumenRendimiento;

  if (NETWORK_PASSPHRASE !== Networks.TESTNET) {
    return Response.json({
      configurado: false,
      red: "PUBLIC",
      mensaje: "El monitor de DeFindex está habilitado únicamente en Testnet.",
      resumen,
    }, { headers: cabecerasSinCache });
  }

  const vaultId = process.env.DEFINDEX_VAULT_CONTRACT_ID?.trim() ?? "";
  if (!vaultId || !USDC_CONTRACT_ID) {
    return Response.json({
      configurado: false,
      red: "TESTNET",
      mensaje: "Configura DEFINDEX_VAULT_CONTRACT_ID y NEXT_PUBLIC_USDC_CONTRACT_ID para habilitar la lectura.",
      resumen,
    }, { headers: cabecerasSinCache });
  }
  if (!esContrato(vaultId) || !esContrato(USDC_CONTRACT_ID)) {
    throw new ErrorApi("La dirección de la bóveda o del activo USDC no tiene un formato de contrato Stellar válido.", 503);
  }

  try {
    const [estado, bovedaContrato] = await Promise.all([
      leerEstadoDeFindex(vaultId, USDC_CONTRACT_ID),
      leerBovedaDeRendimiento(),
    ]);
    return Response.json({
      configurado: true,
      red: "TESTNET",
      vaultId,
      activoPrestamo: USDC_CONTRACT_ID,
      bovedaConfiguradaEnContrato: bovedaContrato,
      coincideBovedaContrato: bovedaContrato === vaultId,
      ...estado,
      resumen,
      consultadoEn: new Date().toISOString(),
    }, { headers: cabecerasSinCache });
  } catch {
    throw new ErrorApi("No se pudo leer la configuración y los saldos de DeFindex en Soroban. Revisa el contrato y vuelve a intentar.", 503);
  }
});
