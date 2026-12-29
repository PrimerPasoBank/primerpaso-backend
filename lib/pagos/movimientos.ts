// Movimientos de la cuenta: se leen de Stellar, se guardan y se les agrega
// contexto (persona, nota, crédito).
import "server-only";
import { medir } from "@/lib/comun/tiempos";
import { ErrorApi, linkTx } from "@/lib/comun/api";
import { leerMovimientos } from "@/lib/cadena/movimientos";
import { contextoDe, tipoDe, titulo, type Contexto, type Movimiento } from "@/lib/pagos/describir";
import { hayFiltros, parametrosDe, type Filtros } from "@/lib/pagos/filtros-movimientos";
import { consultarEnvio } from "@/lib/pagos/transferencias";
import type { Usuario } from "@/lib/seguridad/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const POR_PAGINA = 20;
const falla = () => new ErrorApi("No pudimos cargar tus movimientos. Intenta de nuevo en un momento", 503);

/**
 * Trae de la red lo nuevo de una cuenta. Repetirlo no duplica nada.
 * Devuelve hasta qué ledger quedó leída.
 */
export async function importarMovimientos(profileId: string, address: string): Promise<number> {
  const db = supabaseAdmin();
  const w = await db.from("wallets").select("movements_cursor").eq("address", address).eq("profile_id", profileId).maybeSingle();
  if (w.error || !w.data) throw falla();
  const { movimientos, cursor, hasta } = await leerMovimientos(address, w.data.movements_cursor);
  if (movimientos.length) {
    const { error } = await db.from("account_movements").upsert(
      movimientos.map((m) => ({
        event_id: m.eventId,
        address,
        profile_id: profileId,
        direction: m.sentido,
        counterparty: m.contraparte,
        amount_stroops: Number(m.stroops),
        tx_hash: m.txHash,
        occurred_at: m.fecha,
      })),
      { onConflict: "event_id,address", ignoreDuplicates: true },
    );
    if (error) throw falla();
  }
  // El cursor avanza solo después de guardar: si algo falla, se vuelve a leer.
  // Y solo si nadie lo movió mientras tanto (la app, otra pestaña o el cron
  // pueden importar a la vez): así nunca retrocede.
  const previo = w.data.movements_cursor;
  if (cursor !== previo) {
    const q = db.from("wallets").update({ movements_cursor: cursor }).eq("address", address);
    await (previo === null ? q.is("movements_cursor", null) : q.eq("movements_cursor", previo));
  }
  return hasta;
}

/** Cierra envíos propios que quedaron sin respuesta de la red. */
async function resolverPendientes(user: Usuario) {
  const { data } = await supabaseAdmin()
    .from("transfers").select("id").eq("sender_id", user.id).eq("status", "pending")
    .order("created_at", { ascending: false }).limit(3);
  await Promise.allSettled((data ?? []).map((t) => consultarEnvio(user, t.id)));
}

/**
 * Saldo con el que se importó por última vez cada cuenta (en este servidor).
 * Si el saldo no cambió, no hubo movimientos y no hace falta leer la red. El
 * tope de un minuto cubre el caso raro de recibir y gastar lo mismo entre dos
 * consultas; el cron completa lo que falte.
 *
 * El RPC reparte las consultas entre nodos: el saldo puede venir de uno que
 * ya vio un pago y los eventos de otro que aún no. Solo se da por al día si
 * los eventos llegaron al menos al ledger en que se leyó el saldo.
 */
const importados = new Map<string, { saldo: bigint; en: number }>();
const VIGENCIA_MS = 60_000;

/**
 * Con el lector único corriendo (LECTOR_ACTIVO=true) los movimientos ya están
 * en la base: la API no lee la red por cada persona ni guarda nada en su
 * memoria. Sin él, cada pantalla importa lo suyo (modo de desarrollo).
 */
export const lectorActivo = () => process.env.LECTOR_ACTIVO === "true";

/**
 * Pone al día la cuenta. Si la red falla, se muestra lo ya guardado.
 * Con el saldo recién leído se salta la lectura de eventos cuando nada
 * cambió; sin él, siempre lee.
 */
export async function actualizarCuenta(user: Usuario, leido?: { saldo: bigint | null; ledger: number }): Promise<void> {
  const address = user.wallet;
  if (!address) return;
  if (lectorActivo()) {
    await resolverPendientes(user).catch((e) => console.error("[movimientos]", e));
    return;
  }
  const saldo = leido?.saldo;
  const visto = importados.get(address);
  const alDia = saldo != null && visto?.saldo === saldo && Date.now() - visto.en < VIGENCIA_MS;
  const importar = alDia
    ? Promise.resolve()
    : importarMovimientos(user.id, address).then((hasta) => {
        if (saldo == null || hasta < leido!.ledger) return;
        if (importados.size > 10_000) importados.clear(); // memoria acotada
        importados.set(address, { saldo, en: Date.now() });
      });
  const r = await Promise.allSettled([resolverPendientes(user), importar]);
  for (const x of r) if (x.status === "rejected") console.error("[movimientos]", x.reason);
}

/** Mantiene completas las cuentas de quienes no abren la app (la usa el cron). */
export async function importarTodas(): Promise<{ cuentas: number; errores: number }> {
  const { data, error } = await supabaseAdmin().from("wallets").select("profile_id, address");
  if (error) throw falla();
  let errores = 0;
  for (let i = 0; i < data.length; i += 5) {
    const r = await Promise.allSettled(data.slice(i, i + 5).map((w) => importarMovimientos(w.profile_id, w.address)));
    errores += r.filter((x) => x.status === "rejected").length;
  }
  return { cuentas: data.length, errores };
}

async function contexto(userId: string, hashes: string[]): Promise<Contexto> {
  const db = supabaseAdmin();
  const [t, l, p, g] = await Promise.all([
    // Los nombres vienen en la misma consulta: una ida a la base menos.
    db
      .from("transfers")
      .select("tx_hash, note, sender_id, de:profiles!transfers_sender_id_fkey(full_name, handle), para:profiles!transfers_recipient_id_fkey(full_name, handle)")
      .in("tx_hash", hashes)
      .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`),
    db.from("loans").select("opened_tx_hash").in("opened_tx_hash", hashes),
    db.from("payments").select("tx_hash").in("tx_hash", hashes),
    db.from("collateral_events").select("tx_hash, type").in("tx_hash", hashes),
  ]);
  if (t.error || l.error || p.error || g.error) throw falla();
  const nombre = (persona: { full_name: string | null; handle: string | null } | null) =>
    persona ? persona.full_name?.trim() || `@${persona.handle}` : "Otra persona";
  return {
    envios: new Map(t.data.flatMap((x) => (x.tx_hash ? [[x.tx_hash, { nombre: nombre(x.sender_id === userId ? x.para : x.de), nota: x.note }] as const] : []))),
    aperturas: new Set(l.data.map((x) => x.opened_tx_hash!)),
    cuotas: new Set(p.data.map((x) => x.tx_hash)),
    garantias: new Map(g.data.map((x) => [x.tx_hash, x.type])),
  };
}

type Pagina = { movimientos: Movimiento[]; hayMas: boolean };
type FilaMovimiento = { event_id: string; direction: string; counterparty: string | null; amount_stroops: number; tx_hash: string; occurred_at: string };

function armarPagina(data: FilaMovimiento[], limite: number, c: Contexto): Pagina {
  return {
    hayMas: data.length > limite,
    movimientos: data.slice(0, limite).map((f) => ({
      id: f.event_id,
      tipo: tipoDe(f, c),
      ...titulo(f, c),
      stroops: `${f.direction === "out" ? "-" : ""}${f.amount_stroops}`,
      fecha: f.occurred_at,
      link: linkTx(f.tx_hash),
    })),
  };
}

/**
 * Una página de movimientos, del más nuevo al más antiguo, con su contexto en
 * un solo viaje a la base (función movimientos_de, migración 0021). Si la
 * base todavía no tiene la función, se lee por partes.
 */
export async function listarMovimientos(
  user: Usuario,
  { antesDe, limite = POR_PAGINA, filtros = {} }: { antesDe?: string; limite?: number; filtros?: Partial<Filtros> } = {},
): Promise<Pagina> {
  // Con filtros la consulta se mide aparte ("busqueda" en Server-Timing): así se ve
  // cuánto cuesta buscar frente a listar, con datos y no a ojo.
  const { data, error } = await medir(hayFiltros(filtros) ? "busqueda" : "base", async () =>
    supabaseAdmin().rpc("movimientos_de", { p_perfil: user.id, p_antes: antesDe ?? null, p_limite: limite, ...parametrosDe(filtros) }),
  );
  // Sin la función nueva solo se puede listar sin filtros: filtrar a medias mostraría de más.
  if (error?.code === "PGRST202" && !hayFiltros(filtros)) return listarPorPartes(user, { antesDe, limite });
  if (error) throw falla();
  return armarPagina(data, limite, contextoDe(data.slice(0, limite)));
}

async function listarPorPartes(user: Usuario, { antesDe, limite }: { antesDe?: string; limite: number }): Promise<Pagina> {
  let q = supabaseAdmin()
    .from("account_movements").select("*").eq("profile_id", user.id)
    .order("event_id", { ascending: false }).limit(limite + 1);
  if (antesDe) q = q.lt("event_id", antesDe);
  const { data, error } = await q;
  if (error) throw falla();
  const filas = data.slice(0, limite);
  if (!filas.length) return { movimientos: [], hayMas: false };
  return armarPagina(data, limite, await contexto(user.id, [...new Set(filas.map((f) => f.tx_hash))]));
}
