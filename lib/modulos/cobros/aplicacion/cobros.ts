// Cobrar: una persona crea un cobro y comparte su enlace o QR; quien lo abre
// lo paga con el motor de envíos. La base lo cierra al confirmarse el pago.
import "server-only";
import { ErrorApi } from "@/lib/comun/api";
import { ajustes } from "@/lib/modulos/credito/adaptadores/ajustes";
import { perfilDe } from "@/lib/pagos/repositorio";
import { prepararEnvio } from "@/lib/pagos/transferencias";
import type { Usuario } from "@/lib/seguridad/auth";
import { abiertos, cancelar, deCobrador, insertar, pagadores, porCodigo } from "@/lib/modulos/cobros/adaptadores/repositorio";
import {
  esCodigo,
  estadoVisible,
  generarCodigo,
  montoAPagar,
  motivoParaNoPagar,
  vencimiento,
  type Cobro,
  type EstadoVisible,
} from "@/lib/modulos/cobros/dominio/cobro";

export type NuevoCobro = { stroops: bigint | null; concepto: string; dias?: number };

/** Lo que ve cualquiera que abre el enlace: sin datos de la cuenta de quien cobra. */
export type CobroPublico = {
  codigo: string;
  concepto: string;
  /** null: quien paga elige el monto. */
  stroops: string | null;
  estado: EstadoVisible;
  vence: string;
  cobrador: { nombre: string; handle: string };
};

export type CobroPropio = CobroPublico & {
  creado: string;
  pagadoEn: string | null;
  pagadoPor: { nombre: string; handle: string | null } | null;
};

const publico = (c: Cobro, cobrador: CobroPublico["cobrador"], ahora: Date): CobroPublico => ({
  codigo: c.code,
  concepto: c.concept,
  stroops: c.amount_stroops === null ? null : String(c.amount_stroops),
  estado: estadoVisible(c, ahora),
  vence: c.expires_at,
  cobrador,
});

function quienCobra(user: Usuario): CobroPublico["cobrador"] {
  if (!user.handle) throw new ErrorApi("Elige tu usuario para poder cobrar", 409);
  if (!user.wallet) throw new ErrorApi("Activa tu cuenta para poder cobrar", 409);
  return { nombre: user.fullName?.trim() || `@${user.handle}`, handle: user.handle };
}

export async function crearCobro(user: Usuario, d: NuevoCobro, ahora = new Date()): Promise<CobroPublico> {
  const cobrador = quienCobra(user);
  // El máximo lo fija el admin en los ajustes (20 por defecto).
  const [maximo, cuantos] = await Promise.all([ajustes().then((a) => a.maximo_cobros_abiertos), abiertos(user.id, ahora)]);
  if (cuantos >= maximo) {
    throw new ErrorApi(`Tienes ${maximo} cobros abiertos. Cancela alguno para crear otro`, 409);
  }
  // Un código repetido es casi imposible; si pasa, se prueba con otro.
  for (let intento = 0; intento < 3; intento++) {
    const c = await insertar({
      code: generarCodigo(),
      collector_id: user.id,
      // Exacto: textoAStroops limita el monto por debajo de 2^53 stroops.
      amount_stroops: d.stroops === null ? null : Number(d.stroops),
      concept: d.concepto,
      expires_at: vencimiento(ahora, d.dias).toISOString(),
    });
    if (c) return publico(c, cobrador, ahora);
  }
  throw new ErrorApi("No pudimos crear el cobro. Intenta de nuevo", 503);
}

async function cobroExistente(codigo: string): Promise<Cobro> {
  const c = esCodigo(codigo) ? await porCodigo(codigo) : null;
  if (!c) throw new ErrorApi("Este cobro no existe. Revisa el enlace", 404);
  return c;
}

async function cobradorDe(c: Cobro): Promise<CobroPublico["cobrador"]> {
  const p = await perfilDe(c.collector_id);
  if (!p.handle) throw new ErrorApi("Quien te cobra ya no tiene usuario. Pídele que te mande un cobro nuevo", 409);
  return { nombre: p.nombre, handle: p.handle };
}

export async function verCobro(codigo: string, ahora = new Date()): Promise<CobroPublico> {
  const c = await cobroExistente(codigo);
  return publico(c, await cobradorDe(c), ahora);
}

export async function misCobros(user: Usuario, ahora = new Date()): Promise<CobroPropio[]> {
  const lista = await deCobrador(user.id);
  const quien = await pagadores(lista.flatMap((c) => (c.transfer_id ? [c.transfer_id] : [])));
  const cobrador = { nombre: user.fullName?.trim() || `@${user.handle}`, handle: user.handle ?? "" };
  return lista.map((c) => ({
    ...publico(c, cobrador, ahora),
    creado: c.created_at,
    pagadoEn: c.paid_at,
    pagadoPor: c.transfer_id ? (quien.get(c.transfer_id) ?? null) : null,
  }));
}

export async function cancelarCobro(user: Usuario, codigo: string): Promise<void> {
  const c = await cobroExistente(codigo);
  if (c.collector_id !== user.id) throw new ErrorApi("Este cobro no existe. Revisa el enlace", 404);
  if (!(await cancelar(c.id, user.id))) {
    throw new ErrorApi(c.status === "paid" ? "Este cobro ya fue pagado" : "Este cobro ya no está abierto", 409);
  }
}

/**
 * Prepara el envío que paga el cobro. El destino, el monto (si el cobro lo
 * fija) y la nota salen del cobro, no de lo que mande quien paga.
 */
export async function prepararPagoDeCobro(
  user: Usuario,
  codigo: string,
  d: { stroops: bigint | null; clave: string },
  ahora = new Date(),
) {
  const c = await cobroExistente(codigo);
  const motivo = motivoParaNoPagar(c, user.id, ahora);
  if (motivo) throw new ErrorApi(motivo, 409);
  const stroops = montoAPagar(c, d.stroops);
  if (stroops === null) throw new ErrorApi("Escribe cuánto vas a pagar");
  const { handle } = await cobradorDe(c);
  return prepararEnvio(user, { handle, stroops, nota: c.concept, clave: d.clave, cobroId: c.id });
}
