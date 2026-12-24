// Enviar USDC a un @usuario: preparar → firma la persona → enviar → confirmar.
//
// Un envío tiene una sola transacción posible (su hash queda guardado). Así, un
// doble toque o un corte de internet nunca termina en dos pagos: la red acepta
// cada transacción una sola vez.
import "server-only";
import { auditar, ErrorApi, linkTx, notificar } from "@/lib/comun/api";
import { registrarEventos } from "@/lib/comun/eventos";
import { construirPagoUsdc, estadoEnRed, hashDe, saldoUsdcConfirmado, validarPago } from "@/lib/cadena/pagos";
import { remitente } from "@/lib/cadena/remitente";
import { comision } from "@/lib/negocio/tarifas";
import { buscarPorHandle, cerrar, crear, perfilDe, porClave, porId, type Envio, type Persona } from "@/lib/pagos/repositorio";
import type { Usuario } from "@/lib/seguridad/auth";

export type DatosEnvio = { handle: string; stroops: bigint; nota: string | null; clave: string };
export type ResultadoEnvio = { id: string; estado: string; hash: string; link?: string };

const resultado = (e: Envio, estado = e.status): ResultadoEnvio => ({
  id: e.id,
  estado,
  hash: e.tx_hash,
  link: estado === "confirmed" ? linkTx(e.tx_hash) : undefined,
});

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
    const saldo = await saldoUsdcConfirmado(user.wallet);
    if (saldo === null) throw new ErrorApi("Activa tu cuenta para enviar");
    if (saldo < d.stroops + fee) throw new ErrorApi("No tienes saldo suficiente para este envío");
    const tx = await construirPagoUsdc({ origen: user.wallet, destino: para.wallet, stroops: d.stroops });
    envio = await crear({
      sender_id: user.id,
      recipient_id: para.id,
      sender_address: user.wallet,
      recipient_address: para.wallet,
      // Exacto: textoAStroops limita el monto por debajo de 2^53 stroops.
      amount_stroops: Number(d.stroops),
      fee_stroops: Number(fee),
      note: d.nota,
      client_key: d.clave,
      tx_hash: tx.hash,
      unsigned_xdr: tx.xdr,
      expires_at: tx.vence.toISOString(),
    });
  }
  if (envio.recipient_id !== para.id || BigInt(envio.amount_stroops) !== d.stroops || envio.note !== d.nota) {
    throw new ErrorApi("Esta confirmación es de otro envío. Vuelve a empezar", 409);
  }
  return { ...resultado(envio), xdr: envio.unsigned_xdr, vence: envio.expires_at, para: { handle: para.handle, nombre: para.nombre } };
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
  await notificar(e.recipient_id, "transfer_received", {
    transfer_id: e.id,
    de: de.nombre,
    handle: de.handle,
    stroops: String(e.amount_stroops),
  });
  return true;
}

async function confirmar(user: Usuario, e: Envio): Promise<ResultadoEnvio> {
  await cerrarConfirmado(e, user.id, { nombre: user.fullName?.trim() || `@${user.handle}`, handle: user.handle });
  return resultado(e, "confirmed");
}

/** El lector vio en la red la transacción de este envío: queda confirmado. */
export async function confirmarDesdeRed(e: Envio): Promise<boolean> {
  return cerrarConfirmado(e, null, await perfilDe(e.sender_id));
}

/** Pregunta a la red qué pasó con un envío pendiente y lo deja al día. */
async function resolver(user: Usuario, e: Envio): Promise<ResultadoEnvio> {
  if (e.status !== "pending") return resultado(e);
  const estado = await estadoEnRed(e.tx_hash, { creado: new Date(e.created_at), vence: new Date(e.expires_at) });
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

  const tx = await validarPago(signedXdr, { origen: e.sender_address, destino: e.recipient_address, stroops: BigInt(e.amount_stroops) });
  if (hashDe(tx) !== e.tx_hash) throw new ErrorApi("La transacción no corresponde a este envío", 403);

  const r = await remitente().enviar(tx);
  // Un rechazo puede ser por repetida: lo que vale es lo que quedó en la red.
  return r.ok ? confirmar(user, e) : resolver(user, e);
}
