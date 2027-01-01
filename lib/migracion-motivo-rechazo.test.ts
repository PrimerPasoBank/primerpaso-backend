import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos] = [1, 2].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");

let n = 0;
async function pedido(): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into payment_requests (code, collector_id, payer_id, amount_stroops, concept, expires_at)
     values ('Pedido${String(++n).padStart(4, "0")}', '${ana}', '${carlos}', 100, 'pasaje', now() + interval '1 day') returning id`,
  );
  return r.rows[0].id;
}
const rechazar = (id: string, motivo: string | null) =>
  db.exec(`update payment_requests set status = 'declined', decline_reason = ${motivo === null ? "null" : `'${motivo}'`} where id = '${id}'`);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles values ('${ana}'), ('${carlos}');
  `);
  for (const m of ["0009_pagos", "0012_cobros", "0018_familia", "0036_motivo_rechazo"]) await db.exec(migracion(m));
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("un pedido rechazado guarda el motivo, si lo hay", async () => {
  const con = await pedido();
  const sin = await pedido();
  await rechazar(con, "Ya te pagué en efectivo");
  await rechazar(sin, null);
  const r = await db.query<{ id: string; decline_reason: string | null }>(`select id, decline_reason from payment_requests order by code`);
  expect(r.rows.map((x) => x.decline_reason)).toEqual(["Ya te pagué en efectivo", null]);
});

it("el motivo tiene de 1 a 140 caracteres", async () => {
  await expect(rechazar(await pedido(), "")).rejects.toThrow();
  await expect(rechazar(await pedido(), "x".repeat(141))).rejects.toThrow();
});

it("solo un pedido rechazado lleva motivo", async () => {
  const id = await pedido();
  await expect(db.exec(`update payment_requests set decline_reason = 'no' where id = '${id}'`)).rejects.toThrow();
});
