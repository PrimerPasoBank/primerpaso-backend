// Pedir dinero a alguien de la familia: es un cobro con destinatario. Se paga
// con el mismo flujo del cobro (/api/cobros/[codigo]/preparar) y solo lo paga
// o lo rechaza la persona a quien se le pidió.
import "server-only";
import { ErrorApi, notificar } from "@/lib/comun/api";
import { buscarPorHandle } from "@/lib/pagos/repositorio";
import type { Usuario } from "@/lib/seguridad/auth";
import { insertar, porCodigo } from "@/lib/modulos/cobros/adaptadores/repositorio";
import { esCodigo, estadoVisible, generarCodigo, vencimiento, type Cobro, type EstadoVisible } from "@/lib/modulos/cobros/dominio/cobro";
import {
  familiaDe,
  miembrosDe,
  pedidosAbiertos,
  pedidosDe,
  pedidosPara,
  pedidoDelMes,
  perfiles,
  rechazar,
  type PerfilCorto,
} from "@/lib/modulos/familia/adaptadores/repositorio";
import { MAXIMO_PEDIDOS, motivoDeRechazo, motivoParaNoPedir, motivoPorLimite } from "@/lib/modulos/familia/dominio/familia";
import { mesDe, rangoDelMes } from "@/lib/pagos/filtros-movimientos";
import { firma } from "@/lib/modulos/familia/aplicacion/firma";

export type Pedido = {
  codigo: string;
  concepto: string;
  stroops: string;
  estado: EstadoVisible;
  vence: string;
  creado: string;
  /** Quien pidió el dinero. */
  de: { nombre: string; handle: string | null };
  /** A quien se le pidió. */
  para: { nombre: string; handle: string | null };
  /** Por qué lo rechazó, si lo dijo. */
  motivo: string | null;
};
export type MisPedidos = { recibidos: Pedido[]; enviados: Pedido[] };

const corto = (p: PerfilCorto | undefined) => ({ nombre: p?.nombre ?? "Alguien", handle: p?.handle ?? null });

function visible(c: Cobro, quien: Map<string, PerfilCorto>, ahora: Date): Pedido {
  return {
    codigo: c.code,
    concepto: c.concept,
    stroops: String(c.amount_stroops ?? 0),
    estado: estadoVisible(c, ahora),
    vence: c.expires_at,
    creado: c.created_at,
    de: corto(quien.get(c.collector_id)),
    para: corto(c.payer_id ? quien.get(c.payer_id) : undefined),
    motivo: c.decline_reason ?? null,
  };
}

export async function pedirDinero(
  user: Usuario,
  d: { handle: string; stroops: bigint; concepto: string; dias?: number },
  ahora = new Date(),
): Promise<Pedido> {
  if (!user.handle) throw new ErrorApi("Elige tu usuario para pedir dinero", 409);
  if (!user.wallet) throw new ErrorApi("Activa tu cuenta para pedir dinero", 409);
  const familia = await familiaDe(user.id);
  const pagador = await buscarPorHandle(d.handle);
  if (!pagador) throw new ErrorApi("No encontramos ese usuario. Revisa que esté bien escrito", 404);
  const miembros = familia ? await miembrosDe(familia.id) : [];
  const motivo = motivoParaNoPedir(miembros, user.id, pagador.id);
  if (motivo) throw new ErrorApi(motivo, 409);
  // Límite mensual que puso el dueño: solo se consulta lo pedido si hay límite.
  const limite = miembros.find((x) => x.profile_id === user.id)?.monthly_limit_stroops ?? null;
  if (limite !== null) {
    const pedido = await pedidoDelMes(user.id, rangoDelMes(mesDe(ahora)).desde);
    const tope = motivoPorLimite({ limite: BigInt(limite), pedido: BigInt(pedido), monto: d.stroops });
    if (tope) throw new ErrorApi(tope, 409);
  }
  if ((await pedidosAbiertos(user.id, ahora)) >= MAXIMO_PEDIDOS) {
    throw new ErrorApi(`Tienes ${MAXIMO_PEDIDOS} pedidos abiertos. Espera a que te respondan o cancela alguno`, 409);
  }
  for (let intento = 0; intento < 3; intento++) {
    const c = await insertar({
      code: generarCodigo(),
      collector_id: user.id,
      payer_id: pagador.id,
      amount_stroops: Number(d.stroops),
      concept: d.concepto,
      expires_at: vencimiento(ahora, d.dias).toISOString(),
    });
    if (c) {
      await notificar(pagador.id, "money_requested", { codigo: c.code, stroops: String(d.stroops), concepto: d.concepto, ...firma(user) });
      return visible(c, await perfiles([user.id, pagador.id]), ahora);
    }
  }
  throw new ErrorApi("No pudimos crear el pedido. Intenta de nuevo", 503);
}

export async function misPedidos(user: Usuario, ahora = new Date()): Promise<MisPedidos> {
  const [recibidos, enviados] = await Promise.all([pedidosPara(user.id), pedidosDe(user.id)]);
  const todos = [...recibidos, ...enviados];
  // Los nombres llegan con cada pedido; solo se buscan aparte los que falten.
  const quien = new Map<string, PerfilCorto>();
  for (const c of todos) for (const p of [c.de, c.para]) if (p) quien.set(p.id, p);
  const faltan = todos.flatMap((c) => [c.collector_id, ...(c.payer_id ? [c.payer_id] : [])]).filter((id) => !quien.has(id));
  if (faltan.length) for (const [id, p] of await perfiles(faltan)) quien.set(id, p);
  return { recibidos: recibidos.map((c) => visible(c, quien, ahora)), enviados: enviados.map((c) => visible(c, quien, ahora)) };
}

/**
 * Pedidos abiertos que esta persona tiene que pagar, para los pendientes del
 * Inicio. Solo los que le pidieron a ella: los pedidos entre otros familiares
 * no se ven.
 */
export async function pedidosPorPagar(user: Usuario, ahora = new Date(), maximo = 5): Promise<Pedido[]> {
  const recibidos = await pedidosPara(user.id, maximo * 2);
  const abiertos = recibidos.filter((c) => c.payer_id === user.id && estadoVisible(c, ahora) === "abierto").slice(0, maximo);
  const quien = new Map<string, PerfilCorto>();
  for (const c of abiertos) for (const p of [c.de, c.para]) if (p) quien.set(p.id, p);
  const faltan = abiertos.flatMap((c) => [c.collector_id, user.id]).filter((id) => !quien.has(id));
  if (faltan.length) for (const [id, p] of await perfiles([...new Set(faltan)])) quien.set(id, p);
  return abiertos.map((c) => visible(c, quien, ahora));
}

export async function rechazarPedido(user: Usuario, codigo: string, texto?: string): Promise<void> {
  const c = esCodigo(codigo) ? await porCodigo(codigo) : null;
  if (!c || c.payer_id !== user.id) throw new ErrorApi("Este pedido no existe", 404);
  const motivo = motivoDeRechazo(texto);
  if (!(await rechazar(c.id, user.id, motivo))) throw new ErrorApi("Este pedido ya fue pagado o cancelado", 409);
  await notificar(c.collector_id, "money_request_declined", { codigo: c.code, concepto: c.concept, ...firma(user), motivo });
}
