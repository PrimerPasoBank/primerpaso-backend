// Enviar USDC a un @usuario: preparar → firma la persona → enviar → confirmar.
//
// Cuenta clásica (G…): un envío tiene una sola transacción posible (su hash
// queda guardado). Cuenta con passkey (C…): la passkey firma una autorización
// con un nonce. En los dos casos, un doble toque o un corte de internet nunca
// termina en dos pagos: la red acepta cada transacción o nonce una sola vez.
import "server-only";
import { auditar, ErrorApi, linkTx, notificar } from "@/lib/comun/api";
import { registrarEventos } from "@/lib/comun/eventos";
import { construirPagoUsdc, estadoEnRed, hashDe, saldoUsdcConfirmado, validarPago } from "@/lib/cadena/pagos";
import { remitente } from "@/lib/cadena/remitente";
import { comision } from "@/lib/negocio/tarifas";
import { dinero } from "@/lib/comun/format";
import {
  buscarPorHandle,
  cerrar,
  crear,
  enviadoDesde,
  guardarHash,
  perfilDe,
  porClave,
  porId,
  salidaDe,
  walletDe,
  type Envio,
  type Persona,
} from "@/lib/pagos/repositorio";
import type { Usuario } from "@/lib/seguridad/auth";
import { ajustes } from "@/lib/modulos/credito/adaptadores/ajustes";
import { revisarLimiteDiario, VENTANA_MS } from "@/lib/pagos/limite-diario";
import { configCuenta } from "@/lib/modulos/cuenta/config";
import { desafioDe, enviarFirmado, ErrorDeRed, nonceDe, prepararEnvio as prepararEnRed } from "@/lib/modulos/cuenta/adaptadores/red";
import { revisarClientData } from "@/lib/modulos/cuenta/dominio/desafio";
import { estadoEnvioPasskey, venceEnvio } from "@/lib/modulos/cuenta/dominio/envio";
import type { Asercion } from "@/lib/modulos/cuenta/dominio/firma";

export type DatosEnvio = {
  handle: string;
  stroops: bigint;
  nota: string | null;
  clave: string;
  /** Cobro que paga este envío, si lo hay. */
  cobroId?: string | null;
};
export type ResultadoEnvio = { id: string; estado: string; hash: string | null; link?: string };

const resultado = (e: Envio, estado = e.status): ResultadoEnvio => ({
  id: e.id,
  estado,
  hash: e.tx_hash,
  link: estado === "confirmed" && e.tx_hash ? linkTx(e.tx_hash) : undefined,
});

const conPasskey = (e: Envio) => Boolean(e.func_xdr);

/** Lo que la web o la app necesitan para pedir la firma de la passkey. */
function pedidoDeFirma(e: Envio, credencialId: string | null) {
  if (!conPasskey(e)) return null;
  return { desafio: desafioDe({ auth: e.auth_xdr!, vence: e.auth_expiration_ledger! }), credencialId, rpId: configCuenta().rpId };
}

/** Destinatario al que se le puede enviar ahora mismo. */
async function destinatario(user: Usuario, handle: string): Promise<Persona & { wallet: string }> {
  const p = await buscarPorHandle(handle);
  if (!p) throw new ErrorApi(`No encontramos a @${handle}`, 404);
  if (p.id === user.id) throw new ErrorApi("No puedes enviarte dinero a ti mismo");
  if (!p.wallet || (await saldoUsdcConfirmado(p.wallet)) === null) {
    throw new ErrorApi(`@${handle} todavía no puede recibir. Pídele que termine de activar su cuenta`, 409);
  }
  return { ...p, wallet: p.wallet };
}

export async function prepararEnvio(user: Usuario, d: DatosEnvio) {
  if (!user.wallet) throw new ErrorApi("Activa tu cuenta para enviar");
  const para = await destinatario(user, d.handle);
  let envio = await porClave(user.id, d.clave);

  if (!envio) {
    const fee = comision("envio", "gratis", d.stroops);
    // Tope de 24 h por persona: se revisa antes de tocar la red.
    const [config, enviado] = await Promise.all([ajustes(), enviadoDesde(user.id, new Date(Date.now() - VENTANA_MS))]);
    const tope = revisarLimiteDiario({ enviado, monto: d.stroops, limiteUsd: config.limite_diario_envio_usd });
    if (tope) throw new ErrorApi(tope, 409);
    const saldo = await saldoUsdcConfirmado(user.wallet);
    if (saldo === null) throw new ErrorApi("Activa tu cuenta para enviar");
    if (saldo < d.stroops + fee) {
      throw new ErrorApi(`Tu saldo no alcanza para este envío: te faltan ${dinero(d.stroops + fee - saldo)}`);
    }
    const base = {
      sender_id: user.id,
      recipient_id: para.id,
      sender_address: user.wallet,
      recipient_address: para.wallet,
      // Exacto: textoAStroops limita el monto por debajo de 2^53 stroops.
      amount_stroops: Number(d.stroops),
      fee_stroops: Number(fee),
      note: d.nota,
      client_key: d.clave,
      payment_request_id: d.cobroId ?? null,
    };
    if ((await walletDe(user.id))?.kind === "contrato") {
      const p = await prepararEnRed(user.wallet, para.wallet, d.stroops).catch((e) => {
        throw e instanceof ErrorDeRed ? new ErrorApi("No pudimos preparar el envío. Intenta de nuevo en un momento", 503) : e;
      });
      envio = await crear({
        ...base,
        func_xdr: p.func,
        auth_xdr: p.auth,
        auth_nonce: nonceDe(p),
        auth_expiration_ledger: p.vence,
        expires_at: venceEnvio(new Date()).toISOString(),
      });
    } else {
      // Un pago clásico no puede ir a una cuenta de contrato (C…).
      if (para.wallet.startsWith("C")) {
        throw new ErrorApi(`@${para.handle} ya usa la cuenta nueva con passkey. Crea la tuya en Perfil para enviarle`, 409);
      }
      const tx = await construirPagoUsdc({ origen: user.wallet, destino: para.wallet, stroops: d.stroops });
      envio = await crear({ ...base, tx_hash: tx.hash, unsigned_xdr: tx.xdr, expires_at: tx.vence.toISOString() });
    }
  }
  if (
    envio.recipient_id !== para.id ||
    BigInt(envio.amount_stroops) !== d.stroops ||
    envio.note !== d.nota ||
    (envio.payment_request_id ?? null) !== (d.cobroId ?? null)
  ) {
    throw new ErrorApi("Esta confirmación es de otro envío. Vuelve a empezar", 409);
  }
  const passkey = pedidoDeFirma(envio, conPasskey(envio) ? ((await walletDe(user.id))?.credential_id ?? null) : null);
  return {
    ...resultado(envio),
    xdr: envio.unsigned_xdr,
    passkey,
    vence: envio.expires_at,
    para: { handle: para.handle, nombre: para.nombre },
  };
}

/**
 * Cierra el envío como confirmado. Solo quien lo cierra avisa: un reintento,
 * o la app y el lector a la vez, no mandan otro aviso. true si lo cerró este.
 */
async function cerrarConfirmado(e: Envio, actorId: string | null, de: { nombre: string; handle: string | null }) {
  if (!(await cerrar(e.id, "confirmed"))) return false;
  await auditar(actorId, "transfer_confirmed", "transfer", e.id, { tx_hash: e.tx_hash });
  await registrarEventos([
    {
      tipo: "envio_confirmado",
      modulo: "pagos",
      clave: `envio:${e.id}`,
      datos: { transfer_id: e.id, sender_id: e.sender_id, recipient_id: e.recipient_id, stroops: String(e.amount_stroops) },
    },
  ]);
  const base = { transfer_id: e.id, de: de.nombre, handle: de.handle, stroops: String(e.amount_stroops) };
  // Si paga un cobro, quien cobra se entera de qué cobro le pagaron; si no,
  // sabe para qué es sin abrir nada ("Almuerzo", "Pasaje").
  await (e.payment_request_id
    ? notificar(e.recipient_id, "request_paid", { ...base, concepto: e.note })
    : notificar(e.recipient_id, "transfer_received", { ...base, nota: e.note }));
  return true;
}

async function confirmar(user: Usuario, e: Envio): Promise<ResultadoEnvio> {
  await cerrarConfirmado(e, user.id, { nombre: user.fullName?.trim() || `@${user.handle}`, handle: user.handle });
  return resultado(e, "confirmed");
}

/** Envío con passkey: manda la salida de dinero que vio el lector, no un hash. */
async function resolverPasskey(user: Usuario, e: Envio): Promise<ResultadoEnvio> {
  const r = estadoEnvioPasskey({ ahora: new Date(), vence: new Date(e.expires_at), salida: await salidaDe(e) });
  if (r.estado === "confirmado") {
    if (e.tx_hash !== r.hash) await guardarHash(e.id, r.hash);
    return confirmar(user, { ...e, tx_hash: r.hash });
  }
  if (r.estado === "fallido") {
    await cerrar(e.id, "failed");
    return resultado(e, "failed");
  }
  return resultado(e);
}

/** El lector vio en la red la transacción de este envío: queda confirmado. */
export async function confirmarDesdeRed(e: Envio): Promise<boolean> {
  return cerrarConfirmado(e, null, await perfilDe(e.sender_id));
}

/** Pregunta a la red qué pasó con un envío pendiente y lo deja al día. */
async function resolver(user: Usuario, e: Envio): Promise<ResultadoEnvio> {
  if (e.status !== "pending") return resultado(e);
  if (conPasskey(e)) return resolverPasskey(user, e);
  const estado = await estadoEnRed(e.tx_hash!, { creado: new Date(e.created_at), vence: new Date(e.expires_at) });
  if (estado === "confirmado") return confirmar(user, e);
  if (estado === "fallido" || estado === "vencido") {
    await cerrar(e.id, "failed");
    return resultado(e, "failed");
  }
  return resultado(e);
}

async function propio(user: Usuario, id: string): Promise<Envio> {
  const e = await porId(user.id, id);
  if (!e) throw new ErrorApi("Envío no encontrado", 404);
  return e;
}

export async function consultarEnvio(user: Usuario, id: string): Promise<ResultadoEnvio> {
  return resolver(user, await propio(user, id));
}

export async function enviar(user: Usuario, { id, signedXdr }: { id: string; signedXdr: string }): Promise<ResultadoEnvio> {
  const e = await propio(user, id);
  if (e.status === "confirmed") return resultado(e);
  if (e.status === "failed") throw new ErrorApi("Este envío no salió y tu dinero sigue en tu cuenta. Haz uno nuevo", 409);

  if (conPasskey(e)) throw new ErrorApi("Este envío se confirma con tu passkey", 409);

  const tx = await validarPago(signedXdr, { origen: e.sender_address, destino: e.recipient_address, stroops: BigInt(e.amount_stroops) });
  if (hashDe(tx) !== e.tx_hash) throw new ErrorApi("La firma no corresponde a este envío. Vuelve a prepararlo", 403);

  const r = await remitente().enviar(tx);
  // Un rechazo puede ser por repetida: lo que vale es lo que quedó en la red.
  return r.ok ? confirmar(user, e) : resolver(user, e);
}

/**
 * Envío con passkey: revisa que la firma sea de este envío y desde un origen
 * permitido, la pone sobre la copia del servidor (el cliente nunca manda la
 * autorización) y lo envía. Repetirlo no paga dos veces.
 */
export async function enviarConPasskey(user: Usuario, id: string, asercion: Asercion): Promise<ResultadoEnvio> {
  const e = await propio(user, id);
  if (e.status === "confirmed") return resultado(e);
  if (e.status === "failed") throw new ErrorApi("Este envío no salió y tu dinero sigue en tu cuenta. Haz uno nuevo", 409);
  if (!conPasskey(e)) throw new ErrorApi("Este envío se confirma de otra forma", 409);

  const w = await walletDe(user.id);
  if (!w || w.kind !== "contrato" || w.address !== e.sender_address || !w.credential_id || !w.public_key) {
    throw new ErrorApi("Este envío no es de tu cuenta actual", 403);
  }
  const preparado = { func: e.func_xdr!, auth: e.auth_xdr!, vence: e.auth_expiration_ledger! };
  const desafio = desafioDe(preparado);
  try {
    revisarClientData(asercion.clientDataJSON, { desafio, tipo: "webauthn.get", origenes: configCuenta().origenes });
  } catch (err) {
    throw new ErrorApi((err as Error).message, 403);
  }

  try {
    const r = await enviarFirmado(
      { ...preparado, desafio },
      { clave: Buffer.from(w.public_key, "hex"), credencial: Buffer.from(w.credential_id, "base64url") },
      asercion,
      (hash) => guardarHash(e.id, hash),
    );
    const actual = { ...e, tx_hash: r.hash ?? e.tx_hash };
    return r.ok ? confirmar(user, actual) : resolver(user, actual);
  } catch (err) {
    if (!(err instanceof ErrorDeRed)) throw err;
    // La red no lo aceptó: o la firma no sirve, o ya se envió antes (nonce usado).
    const previo = await propio(user, id);
    if (previo.tx_hash) return resolver(user, previo);
    throw new ErrorApi("No pudimos validar tu firma. Vuelve a intentarlo", 400);
  }
}
