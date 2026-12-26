import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const migracion = readFileSync(new URL("../supabase/migrations/0024_limpieza.sql", import.meta.url), "utf8");
const cuantos = async (tabla: string) => (await db.query<{ n: number }>(`select count(*)::int n from ${tabla}`)).rows[0].n;
const limpiar = async (lote = 5000) =>
  (await db.query<{ r: Record<string, number> }>(`select limpiar_datos_viejos($1) r`, [lote])).rows[0].r;

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table passkey_challenges (id uuid primary key default gen_random_uuid(), expires_at timestamptz not null);
    create table prepared_transactions (tx_hash text primary key, expires_at timestamptz not null, confirmed_at timestamptz);
    create table auth_rate_limits (key text primary key, window_start timestamptz not null);
    create table notifications (id uuid primary key default gen_random_uuid(), read_at timestamptz);
    create table eventos (id bigint generated always as identity primary key, procesado timestamptz);
  `);
  await db.exec(migracion);
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("borra solo lo vencido, lo leído hace mucho y lo ya procesado", async () => {
  await db.exec(`
    insert into passkey_challenges (expires_at) values (now() - interval '2 days'), (now() - interval '1 hour'), (now() + interval '5 minutes');
    insert into prepared_transactions values
      ('vieja', now() - interval '8 days', null),
      ('confirmada', now() - interval '30 days', now() - interval '30 days'),
      ('reciente', now() - interval '1 day', null);
    insert into auth_rate_limits values ('vieja', now() - interval '2 days'), ('actual', now());
    insert into notifications (read_at) values (now() - interval '91 days'), (now() - interval '10 days'), (null);
    insert into eventos (procesado) values (now() - interval '31 days'), (now() - interval '1 day'), (null);
  `);

  expect(await limpiar()).toEqual({ desafios: 1, preparadas: 1, intentos: 1, avisos: 1, eventos: 1 });
  expect(await cuantos("passkey_challenges")).toBe(2);
  expect((await db.query<{ tx_hash: string }>(`select tx_hash from prepared_transactions order by 1`)).rows.map((r) => r.tx_hash))
    .toEqual(["confirmada", "reciente"]);
  expect(await cuantos("auth_rate_limits")).toBe(1);
  expect(await cuantos("notifications")).toBe(2);
  expect(await cuantos("eventos")).toBe(2);
});

it("borra por lotes: cada llamada quita como mucho el lote pedido", async () => {
  await db.exec(`insert into notifications (read_at) select now() - interval '100 days' from generate_series(1, 5)`);
  expect((await limpiar(2)).avisos).toBe(2);
  expect((await limpiar(2)).avisos).toBe(2);
  expect((await limpiar(2)).avisos).toBe(1);
  expect((await limpiar(2)).avisos).toBe(0);
});

it("los clientes no pueden llamarla", async () => {
  await db.exec("set role authenticated");
  try {
    await expect(limpiar()).rejects.toThrow("permission denied");
  } finally {
    await db.exec("reset role");
  }
});
