// El dominio de cada módulo es cálculo puro: se prueba sin base, sin red y sin Next.
// Si un archivo del dominio necesita algo de afuera, va en aplicación o adaptadores.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MODULOS = join(process.cwd(), "lib/modulos");
const PROHIBIDOS = [
  /^server-only$/,
  /^next(\/|$)/,
  /^@supabase\//,
  /^@\/lib\/supabase\//,
  /^@\/lib\/cadena\//,
  /^@\/lib\/seguridad\//,
  /^@\/lib\/comun\/api$/,
  /\/(aplicacion|adaptadores)\//,
];

/** Lo que importa un archivo en tiempo de ejecución (sin contar `import type`). */
export function importsDe(fuente: string): string[] {
  const rutas: string[] = [];
  for (const m of fuente.matchAll(/^import\s+(type\s+)?[^;]*?from\s+"([^"]+)"|^import\s+"([^"]+)"/gm)) {
    if (m[1]) continue;
    rutas.push(m[2] ?? m[3]);
  }
  return rutas;
}

const archivosDelDominio = readdirSync(MODULOS, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) => {
    const carpeta = join(MODULOS, d.name, "dominio");
    try {
      return readdirSync(carpeta)
        .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
        .map((f) => `${d.name}/dominio/${f}`);
    } catch {
      return [];
    }
  });

describe("el dominio de cada módulo no depende de afuera", () => {
  it("hay archivos de dominio que revisar", () => {
    expect(archivosDelDominio.length).toBeGreaterThan(5);
    expect(archivosDelDominio).toContain("credito/dominio/calculos.ts");
  });

  it.each(archivosDelDominio)("%s", (archivo) => {
    const malos = importsDe(readFileSync(join(MODULOS, archivo), "utf8")).filter((r) => PROHIBIDOS.some((p) => p.test(r)));
    expect(malos).toEqual([]);
  });

  it("detecta un import prohibido y deja pasar uno de tipos", () => {
    const fuente = 'import "server-only";\nimport type { Usuario } from "@/lib/seguridad/auth";\nimport { x } from "@/lib/modulos/credito/adaptadores/repositorio";\n';
    expect(importsDe(fuente)).toEqual(["server-only", "@/lib/modulos/credito/adaptadores/repositorio"]);
  });
});
