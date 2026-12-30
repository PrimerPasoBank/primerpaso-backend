// Un cobro por su código, para la página de pago. No exige sesión: quien
// recibe el enlace ve quién le cobra y cuánto antes de ingresar. Solo muestra
// el nombre y el @usuario de quien cobra.
//
// No depende de la sesión: la caché compartida (CDN) puede guardarlo 10 s y
// servirlo 20 s más mientras lo renueva. Un cobro que se paga o se cancela se
// ve así a lo sumo medio minuto tarde, y pagarlo igual lo vuelve a revisar.
import { manejar } from "@/lib/comun/api";
import { verCobro } from "@/lib/modulos/cobros/aplicacion/cobros";
import { limitarAuth } from "@/lib/seguridad/limite";

export const GET = manejar(async (req: Request, { params }: { params: Promise<{ codigo: string }> }) => {
  // Por IP: nadie puede recorrer códigos al azar.
  const limite = await limitarAuth(req, "ver-cobro");
  if (limite) return limite;
  return Response.json(
    { cobro: await verCobro((await params).codigo) },
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=10, stale-while-revalidate=20" } },
  );
});
