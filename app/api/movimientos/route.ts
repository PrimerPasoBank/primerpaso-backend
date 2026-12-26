// Historial de la cuenta, por páginas (?antesDe=<id del último que se ve>).
import { z } from "zod";
import { ErrorApi, exigirCliente, manejar } from "@/lib/comun/api";
import { actualizarCuenta, lectorActivo, listarMovimientos } from "@/lib/pagos/movimientos";

const schema = z.string().regex(/^\d{19}-\d{10}$/).optional();

export const GET = manejar(async (req: Request) => {
  const user = await exigirCliente();
  const antesDe = schema.safeParse(new URL(req.url).searchParams.get("antesDe") ?? undefined);
  if (!antesDe.success) throw new ErrorApi("No encontramos esa página");
  const pagina = { antesDe: antesDe.data };
  // Solo la primera página pone al día la cuenta. Con el lector activo los
  // movimientos ya están en la base: se cierran pendientes y se lista a la vez.
  if (antesDe.data) return Response.json(await listarMovimientos(user, pagina));
  if (lectorActivo()) {
    const [, lista] = await Promise.all([actualizarCuenta(user), listarMovimientos(user, pagina)]);
    return Response.json(lista);
  }
  await actualizarCuenta(user);
  return Response.json(await listarMovimientos(user, pagina));
});
