import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos] = [1, 2].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");
const cobro = (code: string) =>
  db.exec(`insert into payment_requests (code, collector_id, amount_stroops, concept, expires_at)
           values ('${code}', '${ana}', 100, 'almuerzo', now() + interval '1 day')`);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles values ('${ana}'), ('${carlos}');
  `);
  await db.exec(migracion("0009_pagos"));
  await db.exec(migracion("0012_cobros"));
  await cobro("Abcdef1234");
}, 30_000);
afterAll(async () => { await db.close(); });

it("el código es corto, sin símbolos y único", async () => {
  await expect(cobro("Abcdef1234")).rejects.toThrow("payment_requests_code_key");
  await expect(cobro("corto")).rejects.toThrow("payment_requests_code_check");
  await expect(cobro("con-guion1")).rejects.toThrow("payment_requests_code_check");
});

it("un cobro pagado siempre tiene su envío y su fecha de pago", async () => {
  await expect(db.exec("update payment_requests set status = 'paid' where code = 'Abcdef1234'")).rejects.toThrow(
    "payment_requests_pagado",
  );
});

it("el monto, si lo hay, es positivo, y el concepto no queda vacío", async () => {
  await expect(db.exec(`insert into payment_requests (code, collector_id, amount_stroops, concept, expires_at)
    values ('Zzzzzzzzz1', '${ana}', 0, 'x', now() + interval '1 day')`)).rejects.toThrow("amount_stroops_check");
  await expect(db.exec(`insert into payment_requests (code, collector_id, concept, expires_at)
    values ('Zzzzzzzzz2', '${ana}', '', now() + interval '1 day')`)).rejects.toThrow("concept_check");
});

it("cada quien ve solo sus cobros y no puede escribirlos", async () => {
  await db.exec(`select set_config('test.uid', '${carlos}', false); set role authenticated`);
  try {
    expect((await db.query("select * from payment_requests")).rows).toEqual([]);
    await expect(db.exec("update payment_requests set concept = 'x'")).rejects.toThrow("permission denied");
  } finally { await db.exec("reset role"); }
  await db.exec(`select set_config('test.uid', '${ana}', false); set role authenticated`);
  try {
    expect((await db.query("select code from payment_requests")).rows).toEqual([{ code: "Abcdef1234" }]);
  } finally { await db.exec("reset role"); }
});
