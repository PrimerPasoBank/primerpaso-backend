import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos] = [1, 2].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const insertar = (de: string, dir: string) =>
  db.exec(`insert into account_movements values ('evento-1', 'G${de}', '${de}', '${dir}', null, 10, 'tx', now())`);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
    create table profiles(id uuid primary key); create table wallets(id int);
    insert into profiles values ('${ana}'), ('${carlos}');
  `);
  await db.exec(readFileSync(new URL("../../supabase/migrations/0010_movimientos.sql", import.meta.url), "utf8"));
  await insertar(ana, "out");
}, 30_000);
afterAll(async () => { await db.close(); });

it("un mismo pago queda una vez para quien envía y otra para quien recibe", async () => {
  await expect(insertar(ana, "out")).rejects.toThrow("account_movements_pkey");
  await insertar(carlos, "in");
});

it("cada quien ve solo sus movimientos y no puede escribirlos", async () => {
  await db.exec(`select set_config('test.uid', '${ana}', false); set role authenticated`);
  try {
    const { rows } = await db.query<{ direction: string }>("select direction from account_movements");
    expect(rows).toEqual([{ direction: "out" }]);
    await expect(db.exec("delete from account_movements")).rejects.toThrow("permission denied");
  } finally { await db.exec("reset role"); }
});
