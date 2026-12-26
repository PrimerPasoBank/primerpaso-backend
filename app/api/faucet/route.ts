// Faucet de Testnet (dinero de prueba). Acciones:
//  - "airdrop":   fondea XLM con Friendbot.
//  - "trustline": devuelve el XDR de changeTrust al USDC para firmar con la wallet.
//  - "submit":    envía la trustline ya firmada.
//  - "usdc":      el emisor envía USDC de prueba (requiere trustline). A una
//                 cuenta con passkey (C…) se acuña directo: no usa trustline.
// En mainnet no existe: ni dinero de prueba ni reenvío de transacciones ajenas.
import { getSessionUser, errorJson, errorInterno } from "@/lib/seguridad/auth";
import {
  fundWithFriendbot,
  tieneTrustlineUsdc,
  construirTrustlineXdr,
  enviarUsdcDePrueba,
  acunarUsdcDePrueba,
  enviarXdrFirmado,
  NETWORK_PASSPHRASE,
} from "@/lib/cadena/stellar";
import { Networks, StrKey } from "@stellar/stellar-sdk";
import { manejar, MENSAJE_SIN_SESION } from "@/lib/comun/api";
import { leerJson } from "@/lib/comun/cuerpo";

/** USDC de prueba por solicitud: alcanza para la garantía del ejemplo (1.250) + intereses. */
const MONTO_USDC = "1500";
const MONTO_STROOPS = 1500n * 10_000_000n;

export const POST = manejar(async (req: Request) => {
  if (NETWORK_PASSPHRASE === Networks.PUBLIC) return errorJson("No encontrado", 404);
  const user = await getSessionUser();
  if (!user) return errorJson(MENSAJE_SIN_SESION, 401);
  if (!user.wallet) return errorJson("Primero crea tu cuenta en Perfil", 400);

  const body = (await leerJson(req)) as Record<string, unknown> | null;
  const action = typeof body?.action === "string" ? body.action : "";
  const address = user.wallet;

  if (StrKey.isValidContract(address)) {
    if (action !== "usdc") return errorJson("Tu cuenta ya está lista: no necesitas este paso", 400);
    const r = await acunarUsdcDePrueba(address, MONTO_STROOPS);
    return Response.json(r, { status: r.ok ? 200 : 502 });
  }

  if (action === "airdrop") {
    const r = await fundWithFriendbot(address);
    return Response.json(r, { status: r.ok ? 200 : 502 });
  }

  if (action === "trustline") {
    if (await tieneTrustlineUsdc(address)) return Response.json({ ok: true, yaExiste: true });
    try {
      return Response.json({ ok: true, xdr: await construirTrustlineXdr(address) });
    } catch (e) {
      return errorInterno(e, "No se pudo preparar la activación de USDC");
    }
  }

  if (action === "submit") {
    const xdr = typeof body?.xdr === "string" ? body.xdr : "";
    if (!xdr) return errorJson("Falta tu firma. Vuelve a intentarlo", 400);
    const r = await enviarXdrFirmado(xdr);
    return Response.json(r, { status: r.ok ? 200 : 502 });
  }

  if (action === "usdc") {
    if (!(await tieneTrustlineUsdc(address))) return errorJson("Primero activa los dólares en tu cuenta", 400);
    const r = await enviarUsdcDePrueba(address, MONTO_USDC);
    return Response.json(r, { status: r.ok ? 200 : 502 });
  }

  return errorJson("Acción desconocida", 400);
});
