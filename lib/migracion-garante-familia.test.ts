import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos] = [1, 2].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = readFileSync(new URL("../supabase/migrations/0019_garante_familia.sql", import.meta.url), "utf8");

beforeAll(async () => {
  // Solo las columnas que toca la migración.
  await db.exec(`
    create table loan_applications (id serial primary key, student_id uuid not null, guarantor_id uuid);
    create table installments (id serial primary key, loan_id uuid not null, due_at timestamptz not null, paid_at timestamptz);
    insert into loan_applications (student_id, guarantor_id) values ('${ana}', '${carlos}'), ('${carlos}', null);
  `);
  await db.exec(migracion);
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("las solicitudes con garante quedan como invitación; las otras sin origen", async () => {
  const r = await db.query<{ guarantor_source: string | null }>("select guarantor_source from loan_applications order by id");
  expect(r.rows.map((x) => x.guarantor_source)).toEqual(["invitation", null]);
});

it("el origen va junto con el garante y solo vale invitación o familia", async () => {
  await db.exec(`insert into loan_applications (student_id, guarantor_id, guarantor_source) values ('${ana}', '${carlos}', 'family')`);
  await expect(db.exec(`insert into loan_applications (student_id, guarantor_id) values ('${ana}', '${carlos}')`)).rejects.toThrow();
  await expect(db.exec(`insert into loan_applications (student_id, guarantor_source) values ('${ana}', 'family')`)).rejects.toThrow();
  await expect(
    db.exec(`insert into loan_applications (student_id, guarantor_id, guarantor_source) values ('${ana}', '${carlos}', 'amigo')`),
  ).rejects.toThrow();
});
