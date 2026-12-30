import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const migracion = readFileSync(new URL("../supabase/migrations/0034_maximo_cobros_abiertos.sql", import.meta.url), "utf8");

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

it("la fila existente queda con 20 cobros abiertos, como hasta ahora", async () => {
  const { rows } = await db.query<{ maximo_cobros_abiertos: number }>("select maximo_cobros_abiertos from platform_settings");
  expect(rows[0].maximo_cobros_abiertos).toBe(20);
});

it("acepta de 1 a 200", async () => {
  await expect(db.exec("update platform_settings set maximo_cobros_abiertos = 0")).rejects.toThrow(/maximo_cobros_check/);
  await expect(db.exec("update platform_settings set maximo_cobros_abiertos = 201")).rejects.toThrow(/maximo_cobros_check/);
  await db.exec("update platform_settings set maximo_cobros_abiertos = 50");
});

it("se puede volver a correr sin error", async () => {
  await db.exec(migracion);
});
