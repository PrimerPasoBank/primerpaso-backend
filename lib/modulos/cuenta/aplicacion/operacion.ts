// Una operación de contrato que firma la persona (garantía, apertura, pago
// de cuota, rescate). Con cuenta clásica (G…) firma una transacción entera;
// con cuenta con passkey (C…) firma solo su autorización. Las rutas usan esto
// y no necesitan saber qué cuenta tiene cada quien.
import "server-only";
import { Keypair, StrKey, type xdr } from "@stellar/stellar-sdk";
import { ErrorApi } from "@/lib/comun/errores";
import type { Tables } from "@/lib/database.types";
import { prepararParaWallet, validarXdr } from "@/lib/cadena/soroban";
import { remitente, type ResultadoEnvio } from "@/lib/cadena/remitente";
import { exigirPreparada, registrarPreparada } from "@/lib/cadena/transacciones";
import { walletDe } from "@/lib/pagos/repositorio";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { configCuenta } from "../config";
import { enviarInvocacion, ErrorDeRed, prepararInvocacion, type InvocacionPreparada } from "../adaptadores/red";
import { revisarClientData } from "../dominio/desafio";
import { venceEnvio } from "../dominio/envio";

export type PedidoDeFirma = { desafio: string; credencialId: string | null; rpId: string };
export type OperacionPreparada = { xdr: string } | { passkey: PedidoDeFirma };
/** Lo que vuelve firmado: la transacción, o la respuesta de la passkey (base64url). */
export type OperacionFirmada =
  | { signedXdr: string }
  | { desafio: string; asercion: { authenticatorData: string; clientDataJSON: string; signature: string } };

type Registro = { perfilId: string; entityId: string; method: string };
const clavePasskey = (desafio: string) => `pk:${desafio}`;
export const esCuentaPasskey = (wallet: string) => StrKey.isValidContract(wallet);

export async function prepararOperacion(
  wallet: string,
  contrato: string,
  args: xdr.ScVal[],
  reg: Registro,
  firmantesServidor: Keypair[] = [],
): Promise<OperacionPreparada> {
  if (!esCuentaPasskey(wallet)) {
    const xdr = await prepararParaWallet(wallet, contrato, reg.method, args, firmantesServidor);
    await registrarPreparada(xdr, reg.perfilId, reg.entityId, reg.method);
    return { xdr };
  }

  let p: InvocacionPreparada;
  try {
    p = await prepararInvocacion(wallet, contrato, reg.method, args, firmantesServidor);
  } catch (e) {
    console.error("[operacion]", e instanceof ErrorDeRed ? e.detalle : e);
    throw new ErrorApi("No pudimos preparar la operación. Revisa tu saldo e intenta de nuevo", 409);
  }
  // Lo que se firmará queda en el servidor: el cliente solo devuelve la firma.
  const { error } = await supabaseAdmin()
    .from("prepared_transactions")
    .upsert(
      {
        tx_hash: clavePasskey(p.desafio),
        profile_id: reg.perfilId,
        entity_id: reg.entityId,
        method: reg.method,
        expires_at: venceEnvio(new Date()).toISOString(),
        result: { func: p.func, auth: p.auth, indice: p.indice, vence: p.vence },
      },
      { onConflict: "tx_hash", ignoreDuplicates: true },
    );
  if (error) throw new ErrorApi("No pudimos preparar la operación. Intenta de nuevo", 503);
  const w = await walletDe(reg.perfilId);
  return { passkey: { desafio: p.desafio, credencialId: w?.credential_id ?? null, rpId: configCuenta().rpId } };
}

/**
 * Comprueba que lo firmado corresponda a lo preparado para esta persona y
 * devuelve con qué clave quedó registrado y cómo enviarlo.
 */
export async function operacionFirmada(
  wallet: string,
  firmada: OperacionFirmada,
  contrato: string,
  reg: Registro,
): Promise<{ clave: string; preparada: Tables<"prepared_transactions">; enviar: () => Promise<ResultadoEnvio> }> {
  if ("signedXdr" in firmada) {
    if (esCuentaPasskey(wallet)) throw new ErrorApi("Esta operación se confirma con tu passkey", 409);
    const tx = validarXdr(firmada.signedXdr, contrato, reg.method, wallet);
    const clave = Buffer.from(tx.hash()).toString("hex");
    const preparada = await exigirPreparada(clave, reg.perfilId, reg.entityId, reg.method);
    return { clave, preparada, enviar: () => remitente().enviar(tx) };
  }

  if (!esCuentaPasskey(wallet)) throw new ErrorApi("Tu cuenta todavía no usa passkey. Créala en Perfil para firmar desde aquí", 409);
  const clave = clavePasskey(firmada.desafio);
  const preparada = await exigirPreparada(clave, reg.perfilId, reg.entityId, reg.method);
  const a = firmada.asercion;
  const asercion = {
    authenticatorData: Buffer.from(a.authenticatorData, "base64url"),
    clientDataJSON: Buffer.from(a.clientDataJSON, "base64url"),
    signature: Buffer.from(a.signature, "base64url"),
  };
  try {
    revisarClientData(asercion.clientDataJSON, { desafio: firmada.desafio, tipo: "webauthn.get", origenes: configCuenta().origenes });
  } catch (e) {
    throw new ErrorApi((e as Error).message, 403);
  }

  const enviar = async () => {
    const w = await walletDe(reg.perfilId);
    if (!w?.credential_id || !w.public_key || w.address !== wallet) throw new ErrorApi("Esta operación no es de tu cuenta actual", 403);
    const p = preparada.result as unknown as Omit<InvocacionPreparada, "desafio">;
    try {
      return await enviarInvocacion(p, { clave: Buffer.from(w.public_key, "hex"), credencial: Buffer.from(w.credential_id, "base64url") }, asercion);
    } catch (e) {
      if (e instanceof ErrorDeRed) return { ok: false, detail: "la red no aceptó la firma" };
      throw e;
    }
  };
  return { clave, preparada, enviar };
}

/** Esquema común para las rutas: transacción firmada o firma de passkey. */
export function firmaDe(cuerpo: unknown): OperacionFirmada | null {
  if (!cuerpo || typeof cuerpo !== "object") return null;
  const body = cuerpo as { signedXdr?: unknown; desafio?: unknown; asercion?: unknown };
  // El XDR firmado es base64; cualquier otra cosa (un número, un objeto) no se acepta.
  if (typeof body.signedXdr === "string" && body.signedXdr) return { signedXdr: body.signedXdr };
  const a = body.asercion && typeof body.asercion === "object" ? (body.asercion as Record<string, unknown>) : undefined;
  const ok = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]+$/.test(v) && v.length <= 10_000;
  if (ok(body.desafio) && a && ok(a.authenticatorData) && ok(a.clientDataJSON) && ok(a.signature)) {
    return { desafio: body.desafio, asercion: { authenticatorData: a.authenticatorData, clientDataJSON: a.clientDataJSON, signature: a.signature } };
  }
  return null;
}
