// Quién envía las transacciones a la red, detrás de una interfaz: hoy el RPC
// de Stellar; para las cuentas con passkey, OpenZeppelin Channels (que paga la
// comisión); más adelante, un relayer propio. Se cambia sin tocar las rutas.
import "server-only";
import { enviarYEsperar } from "@/lib/cadena/stellar";

export type TransaccionFirmada = Parameters<typeof enviarYEsperar>[0];
export type ResultadoEnvio = Awaited<ReturnType<typeof enviarYEsperar>>;

export interface Remitente {
  /** Envía una transacción ya firmada y espera su resultado. */
  enviar(tx: TransaccionFirmada): Promise<ResultadoEnvio>;
}

/** Envía por el RPC de Stellar y consulta por hash hasta tener el resultado. */
export const remitenteRpc: Remitente = { enviar: enviarYEsperar };

let actual: Remitente = remitenteRpc;
/** El remitente en uso. */
export const remitente = () => actual;
/** Cambia el remitente (pruebas, o Channels para las cuentas con passkey). */
export function usarRemitente(r: Remitente) {
  actual = r;
}
