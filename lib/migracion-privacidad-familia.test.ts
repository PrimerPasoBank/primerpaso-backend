// Qué ve cada uno con su propia sesión (RLS), sin pasar por el servidor:
// la familia se ve entre sus miembros, pero el dinero de cada uno no.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const p = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [ana, carlos, luis, rosa] = [1, 2, 3, 4].map(p);
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");

/** Corre la consulta como la persona `uid`, con el rol de un cliente con sesión. */
async function como<T>(uid: string, sql: string): Promise<T[]> {
  await db.exec(`set test.uid = '${uid}'; set role authenticated;`);
  try {
    return (await db.query<T>(sql)).rows;
  } finally {
    await db.exec("reset role");
  }
}

let familia = "";
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
    create table profiles(id uuid primary key); create table wallets(id int);
    insert into profiles values ('${ana}'), ('${carlos}'), ('${luis}'), ('${rosa}');
  `);
  for (const m of ["0009_pagos", "0010_movimientos", "0012_cobros", "0018_familia"]) await db.exec(migracion(m));
  familia = (await db.query<{ id: string }>(`select crear_familia('${ana}', 'Rojas') as id`)).rows[0].id;
  await db.exec(`insert into family_members (family_id, profile_id, invited_by) values ('${familia}', '${carlos}', '${ana}'), ('${familia}', '${luis}', '${ana}')`);
  await db.query(`select aceptar_familia('${familia}', '${carlos}')`);
  // Dinero de Ana: un movimiento suyo y un envío a alguien de fuera.
  await db.exec(`
    insert into account_movements values ('evento-1', 'GANA', '${ana}', 'in', null, 5000000000, 'tx1', now());
    insert into transfers (sender_id, recipient_id, sender_address, recipient_address, amount_stroops, client_key, tx_hash, unsigned_xdr, expires_at, status, confirmed_at)
    values ('${ana}', '${rosa}', 'GANA', 'GROSA', 100, gen_random_uuid(), 'hash1', 'xdr', now() + interval '1 hour', 'confirmed', now());
  `);
}, 30_000);
afterAll(async () => {
  await db.close();
});

describe("RLS de family_members y families", () => {
  it("un miembro ve a su familia, invitaciones incluidas", async () => {
    const filas = await como<{ profile_id: string; status: string }>(carlos, "select profile_id, status from family_members order by profile_id");
    expect(filas).toEqual([
      { profile_id: ana, status: "active" },
      { profile_id: carlos, status: "active" },
      { profile_id: luis, status: "invited" },
    ]);
    expect(await como(carlos, "select name from families")).toEqual([{ name: "Rojas" }]);
  });

  it("quien fue invitado ve la familia que lo invitó, para decidir si entra", async () => {
    expect(await como(luis, "select name from families")).toEqual([{ name: "Rojas" }]);
    expect(await como(luis, "select 1 from family_members")).toHaveLength(3);
  });

  it("alguien de fuera no ve nada de la familia", async () => {
    expect(await como(rosa, "select 1 from family_members")).toHaveLength(0);
    expect(await como(rosa, "select 1 from families")).toHaveLength(0);
  });

  it("con su sesión nadie escribe en la familia: todo pasa por el servidor", async () => {
    await expect(como(ana, `insert into family_members (family_id, profile_id) values ('${familia}', '${rosa}')`)).rejects.toThrow(/permission denied/);
    await expect(como(ana, `update family_members set role = 'owner' where profile_id = '${carlos}'`)).rejects.toThrow(/permission denied/);
    await expect(como(carlos, `delete from family_members where profile_id = '${ana}'`)).rejects.toThrow(/permission denied/);
    await expect(como(ana, `update families set name = 'Otra'`)).rejects.toThrow(/permission denied/);
  });
});

describe("privacidad del dinero dentro de la familia", () => {
  it("un miembro no ve los movimientos ni los envíos de otro miembro", async () => {
    expect(await como(carlos, "select 1 from account_movements")).toHaveLength(0);
    expect(await como(carlos, "select 1 from transfers")).toHaveLength(0);
    // El dueño de la familia tampoco tiene un permiso especial sobre el dinero de los demás.
    expect(await como(ana, `select 1 from account_movements where profile_id <> '${ana}'`)).toHaveLength(0);
  });

  it("cada uno sigue viendo lo suyo", async () => {
    expect(await como(ana, "select amount_stroops from account_movements")).toEqual([{ amount_stroops: 5000000000 }]);
    expect(await como(ana, "select 1 from transfers")).toHaveLength(1);
  });
});
