// Los mensajes de error que ve un cliente no llevan jerga de la red ni del
// código. Se revisan los literales de ErrorApi(...) y errorJson(...) de las
// rutas y módulos que atienden a clientes; las rutas del equipo (admin,
// settings, liquidaciones, revisión de KYC y de solicitudes) quedan fuera.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = join(__dirname, "..", "..");
const CARPETAS = ["app/api", "lib/pagos", "lib/creditos", "lib/modulos", "lib/cadena"];
const DEL_EQUIPO = [
  "app/api/admin/",
  "app/api/settings/",
  "app/api/liquidations/",
  "app/api/cron/",
  "app/api/kyc/review/",
  "app/api/applications/review/",
  "app/api/yield/admin/",
];
const JERGA = /\b(stellar|soroban|usdc|xdr|wallet|trustline|stroops?|testnet|hash|blockchain|on-?chain|ledger|rpc|horizon|sep-?10|pool|kyc|null|undefined)\b/i;

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.ts$/.test(n) && !/\.test\.ts$/.test(n) ? [ruta] : [];
  });
}

function mensajes(codigo: string): string[] {
  const re = /(?:ErrorApi|errorJson)\(\s*(["'`])((?:\\.|(?!\1).)*)\1/g;
  // Lo que va dentro de ${...} es código, no texto que lee el cliente.
  return [...codigo.matchAll(re)].map((m) => m[2].replace(/\$\{[^}]*\}/g, ""));
}

describe("textos de error para clientes", () => {
  const revisados = CARPETAS.flatMap((c) => archivos(join(RAIZ, c)))
    .map((f) => relative(RAIZ, f).split(sep).join("/"))
    .filter((f) => !DEL_EQUIPO.some((p) => f.startsWith(p)));

  it("encuentra los mensajes que revisa", () => {
    const total = revisados.flatMap((f) => mensajes(readFileSync(join(RAIZ, f), "utf8"))).length;
    expect(total).toBeGreaterThan(50);
  });

  it("ningún mensaje lleva jerga técnica", () => {
    const conJerga = revisados.flatMap((f) =>
      mensajes(readFileSync(join(RAIZ, f), "utf8"))
        .filter((m) => JERGA.test(m))
        .map((m) => `${f}: ${m}`),
    );
    expect(conJerga).toEqual([]);
  });
});
