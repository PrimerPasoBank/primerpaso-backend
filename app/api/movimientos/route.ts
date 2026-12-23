// Historial de la cuenta, por páginas (?antesDe=<id del último que se ve>).
import { z } from "zod";
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { actualizarCuenta, listarMovimientos } from "@/lib/pagos/movimientos";

const schema = z.string().regex(/^\d{19}-\d{10}$/).optional();

export const GET = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const antesDe = schema.safeParse(new URL(req.url).searchParams.get("antesDe") ?? undefined);
  if (!antesDe.success) throw new ErrorApi("No encontramos esa página");
  if (!antesDe.data) await actualizarCuenta(user);
  return Response.json(await listarMovimientos(user, { antesDe: antesDe.data }));
});
