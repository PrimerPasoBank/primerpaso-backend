// Cotización para saldar un crédito hoy (GET ?loanId=<id en la cadena>):
// cuánto cuesta y cuánto interés se ahorra. Para pagarlo, /api/payments/prepare
// con principalUsd = capital e interestUsd = interes.
import { ErrorApi, exigirUsuario, manejar } from "@/lib/comun/api";
import { adelantoDe } from "@/lib/modulos/credito/aplicacion/adelanto";

export const GET = manejar(async (req: Request) => {
  const user = await exigirUsuario();
  const loanId = new URL(req.url).searchParams.get("loanId") ?? "";
  if (!/^\d{1,18}$/.test(loanId)) throw new ErrorApi("Ese número de crédito no es válido");
  const adelanto = await adelantoDe(user, Number(loanId));
  return Response.json({ adelanto }, { headers: { "Cache-Control": "private, no-store" } });
});
