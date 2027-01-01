// Verificador público: cualquiera puede comprobar en la blockchain el
// historial y la credencial de buen pagador de una wallet. Solo datos
// on-chain, ningún dato personal, y sin sesión.
import { ErrorApi, manejar } from "@/lib/comun/api";
import { esDireccionStellar, perfilCrediticio } from "@/lib/cadena/credito";

export const GET = manejar(async (_req: Request, { params }: { params: Promise<{ address: string }> }) => {
  const { address } = await params;
  if (!esDireccionStellar(address)) throw new ErrorApi("Esa dirección no es válida: empieza con C o G y tiene 56 caracteres", 400);
  const perfil = await perfilCrediticio(address).catch(() => {
    throw new ErrorApi("No pudimos leer el registro público en este momento. Intenta de nuevo en unos segundos", 503);
  });
  return Response.json({ perfil });
});
