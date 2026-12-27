// Cotización USD→Bs para mostrar el saldo aproximado en bolivianos.
//  GET → pública y con caché corta: es la misma para todos.
//  PUT → solo admin; queda en audit_logs con la cifra anterior.
import { exigirUsuario, manejar, ErrorApi } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";
import { mensajeDeValidacion } from "@/lib/comun/validar";
import { cambioDeCotizacion } from "@/lib/modulos/cotizacion/dominio/cotizacion";
import { cambiarCotizacion, cotizacionVigente } from "@/lib/modulos/cotizacion/aplicacion/cotizacion";

export const GET = manejar(async () => {
  const cotizacion = await cotizacionVigente();
  return Response.json(
    { cotizacion },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } },
  );
});

export const PUT = manejar(async (req: Request) => {
  const user = await exigirUsuario(["admin"]);
  const parsed = cambioDeCotizacion.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  return Response.json({ cotizacion: await cambiarCotizacion(user.id, parsed.data) });
});
