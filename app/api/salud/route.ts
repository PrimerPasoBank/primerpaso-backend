// Salud del servicio para el balanceador y el monitoreo. No expone datos.
import { connection } from "next/server";

export async function GET() {
  await connection();
  return Response.json({ ok: true, servicio: "primerpaso-backend", red: process.env.NEXT_PUBLIC_STELLAR_NETWORK === "PUBLIC" ? "mainnet" : "testnet" });
}
