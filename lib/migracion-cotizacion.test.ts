import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const migracion = readFileSync(new URL("../supabase/migrations/0027_cotizacion_bs.sql", import.meta.url), "utf8");

beforeAll(async () => {
  // Solo la parte de platform_settings que importa aquí, como en 0001_init.
  await db.exec(`
    create table public.platform_settings (
      id boolean default true not null primary key check (id),
      rate_bps integer default 800 not null,
      updated_at timestamptz default now() not null
    );
    insert into platform_settings default values;
  `);
  await db.exec(migracion);
}, 30_000);
afterAll(async () => {
  await db.close();
});

describe("0027_cotizacion_bs", () => {
  it("la fila existente queda con la cotización oficial y su fuente", async () => {
    const { rows } = await db.query<{ bob_por_usd: string; bob_fuente: string }>("select bob_por_usd, bob_fuente from platform_settings");
    expect(Number(rows[0].bob_por_usd)).toBe(6.96);
    expect(rows[0].bob_fuente).toMatch(/Banco Central de Bolivia/);
  });

  it("rechaza cotizaciones absurdas y fuentes vacías", async () => {
    await expect(db.exec("update platform_settings set bob_por_usd = 0")).rejects.toThrow(/bob_por_usd_check/);
    await expect(db.exec("update platform_settings set bob_por_usd = 500")).rejects.toThrow(/bob_por_usd_check/);
    await expect(db.exec("update platform_settings set bob_fuente = ''")).rejects.toThrow(/bob_fuente_check/);
    await db.exec("update platform_settings set bob_por_usd = 9.85, bob_fuente = 'Promedio de casas de cambio'");
  });

  it("se puede volver a correr sin error", async () => {
    await db.exec(migracion);
  });
});
