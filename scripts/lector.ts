// Lector único de la red: un proceso permanente que lee todos los movimientos
// del USDC y los deja en la base. Corre aparte de la API (Vercel no admite
// procesos permanentes): npm run lector
//
// Con la red al día espera unos segundos entre rondas; si va atrasado, sigue
// sin esperar. Si algo falla, reintenta con espera creciente (hasta 1 min).
import { depsReales, procesarRonda } from "../lib/pagos/lector";

const PAUSA_AL_DIA_MS = Number(process.env.LECTOR_PAUSA_MS ?? 4000);
const ESPERA_MAXIMA_MS = 60_000;

let detener = false;
for (const senal of ["SIGINT", "SIGTERM"] as const) {
  process.on(senal, () => {
    console.log(`[lector] ${senal}: termina la ronda en curso y se detiene`);
    detener = true;
  });
}
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const deps = depsReales();
  let fallos = 0;
  let rondas = 0;
  console.log("[lector] iniciado");
  while (!detener) {
    try {
      const r = await procesarRonda(deps);
      fallos = 0;
      rondas++;
      if (r.movimientos || r.confirmados || rondas % 100 === 1) {
        console.log(`[lector] ledger ${r.hasta} · movimientos ${r.movimientos} · envíos confirmados ${r.confirmados}${r.alDia ? "" : " · atrasado"}`);
      }
      if (r.alDia) await esperar(PAUSA_AL_DIA_MS);
    } catch (e) {
      fallos++;
      const ms = Math.min(1000 * 2 ** fallos, ESPERA_MAXIMA_MS);
      console.error(`[lector] la ronda falló (intento ${fallos}); reintenta en ${ms / 1000}s:`, e instanceof Error ? e.message : e);
      await esperar(ms);
    }
  }
  console.log("[lector] detenido");
}

main().catch((e) => {
  console.error("[lector]", e);
  process.exit(1);
});
