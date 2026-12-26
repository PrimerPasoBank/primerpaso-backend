// Lectura del cuerpo JSON con tope de tamaño.
//
// req.json() lee todo lo que llegue antes de mirar si sirve: un pedido de
// varios megas ocupa memoria y CPU de la función aunque después zod lo
// rechace. Aquí se corta en cuanto pasa el tope, haya o no Content-Length.
// Los datos de la API son chicos (montos, códigos, una transacción firmada):
// 64 KiB alcanza con mucho margen.
import { ErrorApi } from "@/lib/comun/errores";

export const MAXIMO_JSON = 64 * 1024;

const demasiado = () => new ErrorApi("La solicitud es demasiado grande", 413);

/**
 * Devuelve el JSON del cuerpo, o `vacio` si no hay cuerpo o no es JSON
 * válido (la validación de cada ruta decide qué responder). Lanza 413 si
 * pasa de `maximo` bytes.
 */
export async function leerJson(req: Request, vacio: unknown = {}, maximo = MAXIMO_JSON): Promise<unknown> {
  const declarado = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declarado) && declarado > maximo) throw demasiado();
  if (!req.body) return vacio;

  const lector = req.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximo) {
      await lector.cancel().catch(() => {});
      throw demasiado();
    }
    partes.push(value);
  }

  const bytes = new Uint8Array(total);
  let desde = 0;
  for (const p of partes) {
    bytes.set(p, desde);
    desde += p.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return vacio;
  }
}
