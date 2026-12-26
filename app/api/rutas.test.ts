// Toda ruta de la API pasa por manejar (errores internos ocultos, tiempos
// por fase, siempre dinámica) o por el secreto del cron. Una ruta nueva que
// se salte las dos falla aquí.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const raiz = fileURLToPath(new URL(".", import.meta.url));

/** Públicas a propósito y sin datos: el balanceador la consulta sin sesión. */
const LIBRES = new Set(["salud/route.ts"]);

function rutas(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return rutas(p);
    return n === "route.ts" ? [p] : [];
  });
}

const todas = rutas(raiz).map((p) => ({ ruta: relative(raiz, p).replaceAll("\\", "/"), codigo: readFileSync(p, "utf8") }));

it("encuentra las rutas de la API", () => {
  expect(todas.length).toBeGreaterThan(40);
});

it("toda ruta pasa por manejar o por el secreto del cron", () => {
  const sueltas = todas
    .filter(({ ruta }) => !LIBRES.has(ruta))
    .filter(({ codigo }) => !/\bmanejar\(/.test(codigo) && !/\bcronAutorizado\(/.test(codigo))
    .map(({ ruta }) => ruta);
  expect(sueltas).toEqual([]);
});

it("ninguna lee el cuerpo sin tope", () => {
  expect(todas.filter(({ codigo }) => /\breq(uest)?\.(json|text|arrayBuffer)\(\)/.test(codigo)).map(({ ruta }) => ruta)).toEqual([]);
});

it("ninguna exporta un handler con function suelta", () => {
  const sueltas = todas
    .filter(({ ruta }) => !LIBRES.has(ruta))
    .filter(({ codigo }) => /export async function (GET|POST|PUT|PATCH|DELETE)\b/.test(codigo) && !/cronAutorizado\(/.test(codigo))
    .map(({ ruta }) => ruta);
  expect(sueltas).toEqual([]);
});
