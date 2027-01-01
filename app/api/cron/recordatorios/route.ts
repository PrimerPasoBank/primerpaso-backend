// Cron diario de recordatorios: avisa las cuotas que vencen en los próximos
// 3 días (lib/modulos/credito/aplicacion/recordatorios.ts). Corre a las 9:00
// de La Paz, para que el aviso llegue de día.
import { cronAutorizado } from "@/lib/seguridad/cron";
import { recordarCuotas } from "@/lib/modulos/credito/aplicacion/recordatorios";

export async function GET(req: Request) {
  if (!cronAutorizado(req)) return Response.json({ error: "No autorizado" }, { status: 401 });
  try {
    const { avisadas } = await recordarCuotas();
    return Response.json({ ok: true, avisadas }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[cron/recordatorios]", (e as Error).message);
    return Response.json({ ok: false }, { status: 503 });
  }
}
