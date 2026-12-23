// Lecturas administrativas de la bóveda DeFindex. No firma ni envía operaciones.
import "server-only";
import { simularLectura } from "@/lib/cadena/stellar";

const STROOPS_POR_USDC = 10_000_000n;

type Registro = Record<string, unknown>;

export type EstadoActivoDeFindex = {
  activo: string;
  compatibleConPrestamo: boolean;
  estrategias: { direccion: string; nombre: string; pausada: boolean | null }[];
  liquidoUsdc: string;
  invertidoUsdc: string;
  totalUsdc: string;
};

function comoRegistro(valor: unknown, contexto: string): Registro {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) {
    throw new Error(`Respuesta inesperada de DeFindex (${contexto})`);
  }
  return valor as Registro;
}

function campo(registro: Registro, ...nombres: string[]): unknown {
  for (const nombre of nombres) {
    if (registro[nombre] !== undefined && registro[nombre] !== null) return registro[nombre];
  }
  return undefined;
}

function comoLista(valor: unknown, contexto: string): unknown[] {
  if (!Array.isArray(valor)) throw new Error(`Respuesta inesperada de DeFindex (${contexto})`);
  return valor;
}

function comoDireccion(valor: unknown, contexto: string): string {
  if (typeof valor === "string" && valor.length > 0) return valor;
  throw new Error(`Falta la dirección del ${contexto} en la respuesta de DeFindex`);
}

function comoStroops(valor: unknown, contexto: string): bigint {
  try {
    if (typeof valor === "bigint" || typeof valor === "string" || typeof valor === "number") {
      return BigInt(valor);
    }
  } catch {
    // Se informa como respuesta inesperada abajo.
  }
  throw new Error(`Falta un saldo válido para ${contexto} en la respuesta de DeFindex`);
}

function stroopsAUsdc(valor: bigint): string {
  const negativo = valor < 0n;
  const absoluto = negativo ? -valor : valor;
  const entero = absoluto / STROOPS_POR_USDC;
  const fraccion = (absoluto % STROOPS_POR_USDC).toString().padStart(7, "0").replace(/0+$/, "");
  return `${negativo ? "-" : ""}${entero}${fraccion ? `.${fraccion}` : ""}`;
}

function direccionEstrategia(valor: unknown): string | null {
  if (typeof valor === "string" && valor.length > 0) return valor;
  if (valor && typeof valor === "object" && !Array.isArray(valor)) {
    const obj = valor as Registro;
    const direccion = campo(obj, "address", "strategy", "strategy_address");
    return typeof direccion === "string" && direccion.length > 0 ? direccion : null;
  }
  return null;
}

/** Lee la configuración y los fondos administrados, sin modificar la bóveda. */
export async function leerEstadoDeFindex(vaultId: string, activoPrestamo: string) {
  const [configuracionNativa, fondosNativos] = await Promise.all([
    simularLectura(vaultId, "get_assets"),
    simularLectura(vaultId, "fetch_total_managed_funds"),
  ]);

  const fondosPorActivo = new Map<string, { liquido: bigint; invertido: bigint; total?: bigint }>();
  for (const valor of comoLista(fondosNativos, "fetch_total_managed_funds")) {
    const fondo = comoRegistro(valor, "fetch_total_managed_funds");
    const direccionActivo = comoDireccion(campo(fondo, "address", "asset", "asset_address"), "activo");
    const liquido = comoStroops(campo(fondo, "idle_amount", "idle", "liquid_amount"), "saldo líquido");
    const invertido = comoStroops(campo(fondo, "invested_amount", "invested"), "saldo invertido");
    const totalNativo = campo(fondo, "total_amount", "total");
    fondosPorActivo.set(direccionActivo, {
      liquido,
      invertido,
      total: totalNativo === undefined ? undefined : comoStroops(totalNativo, "saldo total"),
    });
  }

  const activos = comoLista(configuracionNativa, "get_assets").map((valor): EstadoActivoDeFindex => {
    const config = comoRegistro(valor, "get_assets");
    const direccionActivo = comoDireccion(campo(config, "address", "asset", "asset_address"), "activo");
    const estrategiasNativas = campo(config, "strategies", "strategy");
    const estrategiasLista = Array.isArray(estrategiasNativas)
      ? estrategiasNativas
      : estrategiasNativas === undefined
        ? []
        : [estrategiasNativas];
    const estrategias = estrategiasLista.map((valorEstrategia) => {
      const estrategia = valorEstrategia && typeof valorEstrategia === "object" && !Array.isArray(valorEstrategia)
        ? valorEstrategia as Registro
        : {};
      const direccion = direccionEstrategia(valorEstrategia);
      if (!direccion) throw new Error("Falta la dirección de una estrategia en la respuesta de DeFindex");
      const pausada = campo(estrategia, "paused", "is_paused");
      return {
        direccion,
        nombre: String(campo(estrategia, "name", "strategy_name") ?? "Estrategia"),
        pausada: typeof pausada === "boolean" ? pausada : null,
      };
    });
    const fondos = fondosPorActivo.get(direccionActivo);
    if (!fondos) throw new Error(`DeFindex no devolvió saldos para el activo ${direccionActivo}`);
    const total = fondos.total ?? fondos.liquido + fondos.invertido;

    return {
      activo: direccionActivo,
      compatibleConPrestamo: direccionActivo === activoPrestamo,
      estrategias,
      liquidoUsdc: stroopsAUsdc(fondos.liquido),
      invertidoUsdc: stroopsAUsdc(fondos.invertido),
      totalUsdc: stroopsAUsdc(total),
    };
  });

  return {
    compatibleConPrestamo: activos.some((activo) => activo.compatibleConPrestamo),
    activos,
  };
}
