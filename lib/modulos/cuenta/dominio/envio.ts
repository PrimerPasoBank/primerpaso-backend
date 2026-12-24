// Qué pasó con un envío desde una cuenta con passkey.
//
// La red acepta cada nonce una sola vez, así que el envío se ejecuta como
// mucho una vez, con el hash que sea (un reintento arma otra transacción). Por
// eso lo que manda es la salida de dinero que vio el lector, no un hash:
//   - se vio la salida → confirmado, con el hash de esa salida;
//   - la firma ya venció y no hay salida → no salió y ya no puede salir;
//   - si no, sigue pendiente.

/** Tiempo que se da para firmar y enviar. Cubre los ~360 ledgers de la firma con margen. */
export const MINUTOS_PARA_ENVIAR = 40;

export type EstadoEnvioPasskey = { estado: "confirmado"; hash: string } | { estado: "pendiente" } | { estado: "fallido" };

export function estadoEnvioPasskey(e: { ahora: Date; vence: Date; salida: { tx_hash: string } | null }): EstadoEnvioPasskey {
  if (e.salida) return { estado: "confirmado", hash: e.salida.tx_hash };
  if (e.ahora.getTime() > e.vence.getTime()) return { estado: "fallido" };
  return { estado: "pendiente" };
}

export function venceEnvio(ahora: Date): Date {
  return new Date(ahora.getTime() + MINUTOS_PARA_ENVIAR * 60_000);
}
