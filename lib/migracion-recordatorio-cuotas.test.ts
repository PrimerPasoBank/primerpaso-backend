import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const migracion = readFileSync(new URL("../supabase/migrations/0041_recordatorio_cuotas.sql", import.meta.url), "utf8");

// Lo que pide el cron: cuotas sin pagar ni recordar que vencen en los próximos 3 días.
const POR_RECORDAR = `select id from installments
  where paid_at is null and reminded_at is null
    and due_at > now() and due_at <= now() + interval '3 days'`;

beforeAll(async () => {
  await db.exec(`
    create table installments (
      id serial primary key, loan_id int not null, number int not null,
      due_at timestamptz not null, paid_at timestamptz
    );
  `);
  await db.exec(migracion);
  // Muchas cuotas lejanas o pagadas y unas pocas por recordar.
  await db.exec(`
    insert into installments (loan_id, number, due_at, paid_at)
    select g, 1, now() + (g % 300) * interval '1 day', case when g % 2 = 0 then now() end
    from generate_series(1, 20000) g;
    analyze installments;
  `);
}, 60_000);
afterAll(async () => {
  await db.close();
});

it("cada cuota guarda cuándo se le recordó; al crearse, todavía no", async () => {
  const r = await db.query<{ reminded_at: string | null }>(`select reminded_at from installments limit 1`);
  expect(r.rows[0].reminded_at).toBeNull();
});

it("marcar como recordada solo una vez: la segunda no cambia nada", async () => {
  const [{ id }] = (await db.query<{ id: number }>(`${POR_RECORDAR} limit 1`)).rows;
  const primera = await db.query(`update installments set reminded_at = now() where id = ${id} and reminded_at is null returning id`);
  const segunda = await db.query(`update installments set reminded_at = now() where id = ${id} and reminded_at is null returning id`);
  expect(primera.rows).toHaveLength(1);
  expect(segunda.rows).toHaveLength(0);
});

it("la búsqueda del cron usa el índice de cuotas por recordar", async () => {
  await db.exec(`set enable_seqscan = off`);
  const plan = (await db.query<{ "QUERY PLAN": string }>(`explain ${POR_RECORDAR}`)).rows.map((r) => r["QUERY PLAN"]).join("\n");
  await db.exec(`reset enable_seqscan`);
  expect(plan).toContain("installments_por_recordar");
});
