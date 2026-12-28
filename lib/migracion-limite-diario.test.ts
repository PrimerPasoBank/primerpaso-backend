import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const migracion = readFileSync(new URL("../supabase/migrations/0029_limite_diario_envio.sql", import.meta.url), "utf8");

beforeAll(async () => {
  await db.exec(`
    create table public.platform_settings (id boolean default true not null primary key check (id), rate_bps integer default 800 not null);
    insert into platform_settings default values;
  `);
  await db.exec(migracion);
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("la fila existente queda con $ 1.000 por día", async () => {
  const { rows } = await db.query<{ limite_diario_envio_usd: string }>("select limite_diario_envio_usd from platform_settings");
  expect(Number(rows[0].limite_diario_envio_usd)).toBe(1000);
});

it("no acepta cero, negativos ni cifras absurdas", async () => {
  await expect(db.exec("update platform_settings set limite_diario_envio_usd = 0")).rejects.toThrow(/limite_diario_check/);
  await expect(db.exec("update platform_settings set limite_diario_envio_usd = 2000000")).rejects.toThrow(/limite_diario_check/);
  await db.exec("update platform_settings set limite_diario_envio_usd = 250.50");
});

it("se puede volver a correr sin error", async () => {
  await db.exec(migracion);
});
