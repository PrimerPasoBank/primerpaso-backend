import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const p = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");
const uno = async <T>(sql: string) => (await db.query<T>(sql)).rows[0];

async function familia(dueno: string, ...otros: string[]): Promise<string> {
  const { id } = await uno<{ id: string }>(`select crear_familia('${dueno}', 'Familia') as id`);
  for (const o of otros) {
    await db.exec(`insert into family_members (family_id, profile_id, invited_by) values ('${id}', '${o}', '${dueno}')`);
    await db.query(`select aceptar_familia('${id}', '${o}')`);
  }
  return id;
}
const pasar = async (f: string, dueno: string, nuevo: string) =>
  (await uno<{ r: string }>(`select pasar_administracion('${f}', '${dueno}', '${nuevo}') as r`)).r;
const salir = async (f: string, perfil: string) => (await uno<{ r: string }>(`select salir_de_familia('${f}', '${perfil}') as r`)).r;
const dueno = async (f: string) => (await uno<{ profile_id: string }>(`select profile_id from family_members where family_id = '${f}' and role = 'owner'`))?.profile_id;

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles select ('00000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid from generate_series(1, 12) n;
  `);
  for (const m of ["0009_pagos", "0012_cobros", "0018_familia", "0037_pasar_familia"]) await db.exec(migracion(m));
}, 30_000);
afterAll(async () => {
  await db.close();
});

describe("pasar la administración", () => {
  it("el dueño se la pasa a un miembro activo y queda como miembro", async () => {
    const f = await familia(p(1), p(2), p(3));
    expect(await pasar(f, p(1), p(3))).toBe("ok");
    expect(await dueno(f)).toBe(p(3));
    expect((await uno<{ role: string }>(`select role from family_members where profile_id = '${p(1)}'`)).role).toBe("member");
  });

  it("solo el dueño la pasa, y solo a un miembro activo que no sea él", async () => {
    const f = await familia(p(4), p(5));
    await db.exec(`insert into family_members (family_id, profile_id, invited_by) values ('${f}', '${p(6)}', '${p(4)}')`);
    expect(await pasar(f, p(5), p(4))).toBe("no_es_dueno");
    expect(await pasar(f, p(4), p(4))).toBe("no_es_miembro");
    expect(await pasar(f, p(4), p(6))).toBe("no_es_miembro"); // solo invitado
    expect(await pasar(f, p(4), p(11))).toBe("no_es_miembro"); // de fuera
    expect(await dueno(f)).toBe(p(4));
  });
});

describe("salir siendo dueño", () => {
  it("con más miembros, el dueño no sale sin pasar antes la administración", async () => {
    const f = await familia(p(7), p(8));
    expect(await salir(f, p(7))).toBe("debe_pasar");
    expect(await dueno(f)).toBe(p(7));
    expect(await pasar(f, p(7), p(8))).toBe("ok");
    expect(await salir(f, p(7))).toBe("ok");
    expect(await dueno(f)).toBe(p(8));
  });

  it("solo, el dueño sale y la familia se borra (con sus invitaciones)", async () => {
    const f = await familia(p(9));
    await db.exec(`insert into family_members (family_id, profile_id, invited_by) values ('${f}', '${p(10)}', '${p(9)}')`);
    expect(await salir(f, p(9))).toBe("ok");
    expect((await db.query(`select 1 from families where id = '${f}'`)).rows).toHaveLength(0);
  });

  it("un miembro sale sin más; quien no está, no_es_miembro", async () => {
    const f = await familia(p(12), p(11));
    expect(await salir(f, p(11))).toBe("ok");
    expect(await salir(f, p(11))).toBe("no_es_miembro");
  });

  it("solo la ejecuta el servidor", async () => {
    await db.exec("set role authenticated");
    await expect(db.query(`select pasar_administracion('${p(1)}', '${p(1)}', '${p(2)}')`)).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
  });
});
