import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const migrar = (archivo: string) =>
  db.exec(readFileSync(new URL(`../../supabase/migrations/${archivo}`, import.meta.url), "utf8"));

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create type user_role as enum ('student', 'guarantor', 'operator', 'admin');
    create table profiles(id uuid primary key, full_name text, role user_role not null default 'student');
    alter table profiles enable row level security;
    create policy profiles_select on profiles for select using (true);
    create policy profiles_update_own on profiles for update using (true) with check (true);
    grant all on profiles to anon, authenticated, service_role;
    insert into profiles(id, full_name) values ('${id(1)}', 'Cuenta anterior');
  `);
  await migrar("0007_rol_personal.sql");
  await migrar("0008_cuenta.sql");
}, 30_000);
afterAll(async () => { await db.close(); });

it("las cuentas nuevas son personales y las anteriores conservan su rol", async () => {
  await db.exec(`insert into profiles(id) values ('${id(2)}')`);
  const { rows } = await db.query<{ role: string }>("select role::text from profiles order by id");
  expect(rows.map((r) => r.role)).toEqual(["student", "personal"]);
});

it("no hay dos cuentas con el mismo usuario", async () => {
  await db.exec(`update profiles set handle = 'ana_rojas' where id = '${id(1)}'`);
  await expect(db.exec(`update profiles set handle = 'ana_rojas' where id = '${id(2)}'`)).rejects.toThrow("profiles_handle_key");
});

it.each(["An", "Ana", "1ana", "ana-rojas", "ana rojas", "a".repeat(21)])("la base rechaza el usuario %j", async (handle) => {
  await expect(db.query("update profiles set handle = $1 where id = $2", [handle, id(2)])).rejects.toThrow("profiles_handle_formato");
});

it("el navegador no puede cambiar nombre, usuario ni rol", async () => {
  await db.exec("set role authenticated");
  try {
    for (const cambio of ["full_name = 'Soporte'", "handle = 'otra'", "role = 'admin'"]) {
      await expect(db.exec(`update profiles set ${cambio}`)).rejects.toThrow("permission denied");
    }
    await expect(db.exec(`insert into profiles(id) values ('${id(3)}')`)).rejects.toThrow("permission denied");
  } finally { await db.exec("reset role"); }
});
