import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite({ extensions: { pg_trgm } });
const [ana, carlos, opera] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");
const CUENTA = "C" + "B".repeat(55);

const buscar = async (por: string, valor: string, limite = 20) =>
  (await db.query<{ handle: string; email: string; wallet: string | null }>(
    `select handle, email, wallet from buscar_clientes($1, $2, $3)`,
    [por, valor, limite],
  )).rows;

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create type user_role as enum ('student', 'guarantor', 'operator', 'admin', 'personal');
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create table profiles (id uuid primary key, full_name text, handle text unique, role user_role not null default 'student',
                           created_at timestamptz not null default now());
    create table wallets (profile_id uuid references profiles(id), address text unique, is_primary boolean not null default true);
    insert into auth.users values ('${ana}', 'Ana@Example.test'), ('${carlos}', 'carlos@example.test'), ('${opera}', 'op@example.test');
    insert into profiles (id, full_name, handle, role) values
      ('${ana}', 'Ana Rojas', 'ana_rojas', 'student'),
      ('${carlos}', 'Carlos Mamani', 'carlos', 'personal'),
      ('${opera}', 'Operadora', null, 'operator');
    insert into wallets values ('${ana}', '${CUENTA}', true);
  `);
  await db.exec(migracion("0016_admin_clientes"));
  await db.exec(migracion("0023_buscar_clientes_indexada"));
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("busca por usuario, correo sin mayúsculas, cuenta e id", async () => {
  expect(await buscar("handle", "ana_rojas")).toEqual([{ handle: "ana_rojas", email: "Ana@Example.test", wallet: CUENTA }]);
  expect((await buscar("email", "ana@example.test")).map((r) => r.handle)).toEqual(["ana_rojas"]);
  expect((await buscar("cuenta", CUENTA)).map((r) => r.handle)).toEqual(["ana_rojas"]);
  expect((await buscar("id", carlos)).map((r) => r.handle)).toEqual(["carlos"]);
});

it("por nombre encuentra el nombre o el usuario con guion bajo", async () => {
  expect((await buscar("nombre", "mamani")).map((r) => r.handle)).toEqual(["carlos"]);
  expect((await buscar("nombre", "ana rojas")).map((r) => r.handle)).toEqual(["ana_rojas"]);
});

it("un tipo de búsqueda desconocido no devuelve nada y el límite no pasa de 50", async () => {
  expect(await buscar("todo", "")).toEqual([]);
  const { rows } = await db.query<{ n: number }>(`select count(*)::int n from buscar_clientes('nombre', 'a', 1000)`);
  expect(rows[0].n).toBeLessThanOrEqual(50);
});

it("congelar exige motivo y quién lo hizo; descongelar los borra juntos", async () => {
  await expect(db.exec(`update profiles set frozen_at = now() where id = '${ana}'`)).rejects.toThrow("profiles_congelada");
  await expect(
    db.exec(`update profiles set frozen_at = now(), frozen_reason = 'x', frozen_by = '${opera}' where id = '${ana}'`),
  ).rejects.toThrow("frozen_reason_check");
  await db.exec(`update profiles set frozen_at = now(), frozen_reason = 'Reclamo por fraude', frozen_by = '${opera}' where id = '${ana}'`);
  await db.exec(`update profiles set frozen_at = null, frozen_reason = null, frozen_by = null where id = '${ana}'`);
});

it("un id que no es uuid o un valor vacío no devuelven nada", async () => {
  expect(await buscar("id", "no-es-uuid")).toEqual([]);
  expect(await buscar("nombre", "")).toEqual([]);
  expect(await buscar("handle", "")).toEqual([]);
});

it("el correo exacto se encuentra aunque esté guardado con mayúsculas", async () => {
  expect((await buscar("email", "carlos@example.test")).map((r) => r.handle)).toEqual(["carlos"]);
  expect((await buscar("email", "Ana@Example.test")).map((r) => r.handle)).toEqual(["ana_rojas"]);
});

it("buscar por nombre puede usar el índice de trigramas", async () => {
  await db.exec("set enable_seqscan = off");
  try {
    const { rows } = await db.query<{ "QUERY PLAN": string }>(
      `explain select id from profiles where full_name ilike '%mamani%'`,
    );
    expect(rows.map((r) => r["QUERY PLAN"]).join("\n")).toContain("profiles_nombre_trgm");
  } finally {
    await db.exec("reset enable_seqscan");
  }
});

it("los clientes no pueden llamar a la búsqueda (expone correos)", async () => {
  await db.exec("set role authenticated");
  try {
    await expect(buscar("handle", "ana_rojas")).rejects.toThrow("permission denied");
  } finally {
    await db.exec("reset role");
  }
});
