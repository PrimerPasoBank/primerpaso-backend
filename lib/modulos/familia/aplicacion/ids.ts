// Un id de la URL que no es uuid no existe: se responde 404 sin ir a la base.
import { ErrorApi } from "@/lib/comun/api";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function idValido(id: string, siNo: string): string {
  if (!UUID.test(id)) throw new ErrorApi(siNo, 404);
  return id.toLowerCase();
}
