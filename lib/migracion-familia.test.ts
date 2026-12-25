import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const p = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const [ana, carlos, luis, sofia, diego, eva, rosa] = [1, 2, 3, 4, 5, 6, 7].map(p);
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");

const uno = async <T>(sql: string) => (await db.query<T>(sql)).rows[0];
const crear = async (perfil: string, nombre = "Familia") =>
  (await uno<{ id: string }>(`select crear_familia('${perfil}', '${nombre}') as id`)).id;
const invitar = (familia: string, perfil: string, por = ana) =>
  db.exec(`insert into family_members (family_id, profile_id, invited_by) values ('${familia}', '${perfil}', '${por}')`);
const aceptar = async (familia: string, perfil: string) =>
  (await uno<{ r: string }>(`select aceptar_familia('${familia}', '${perfil}') as r`)).r;
const salir = async (familia: string, perfil: string) =>
  (await uno<{ r: string }>(`select salir_de_familia('${familia}', '${perfil}') as r`)).r;
const miembros = async (familia: string) =>
  (await db.query<{ profile_id: string; role: string; status: string }>(
    `select profile_id, role, status from family_members where family_id = '${familia}' order by profile_id`,
  )).rows;

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles select ('00000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid from generate_series(1, 9) n;
  `);
  for (const m of ["0009_pagos", "0012_cobros", "0018_familia"]) await db.exec(migracion(m));
}, 30_000);
afterAll(async () => {
  await db.close();
});

describe("familia", () => {
  it("se crea con su dueño activo y nadie está en dos familias", async () => {
    const f = await crear(ana);
    expect(await miembros(f)).toEqual([{ profile_id: ana, role: "owner", status: "active" }]);
    await expect(crear(ana)).rejects.toThrow(/ya_en_otra/);
  });

  it("aceptar exige invitación, borra las otras invitaciones y no deja pasar de 5", async () => {
    const f = await crear(carlos);
    expect(await aceptar(f, luis)).toBe("sin_invitacion");
    const otra = await crear(rosa);
    await invitar(otra, luis, rosa);
    for (const x of [luis, sofia, diego, eva]) await invitar(f, x, carlos);
    for (const x of [luis, sofia, diego, eva]) expect(await aceptar(f, x)).toBe("ok");
    expect((await db.query(`select 1 from family_members where profile_id = '${luis}' and status = 'invited'`)).rows).toHaveLength(0);
    await invitar(f, p(8), carlos);
    expect(await aceptar(f, p(8))).toBe("llena");
    // Quien ya está en otra familia no puede aceptar.
    await invitar(otra, sofia, rosa);
    expect(await aceptar(otra, sofia)).toBe("ya_en_otra");
  });

  it("si sale el dueño, pasa a serlo quien entró primero; si sale el último, la familia se borra", async () => {
    const f = await crear(p(9));
    await invitar(f, p(8), p(9));
    expect(await aceptar(f, p(8))).toBe("ok");
    expect(await salir(f, ana)).toBe("no_es_miembro");
    expect(await salir(f, p(9))).toBe("ok");
    expect(await miembros(f)).toEqual([{ profile_id: p(8), role: "owner", status: "active" }]);
    expect(await salir(f, p(8))).toBe("ok");
    expect((await db.query(`select 1 from families where id = '${f}'`)).rows).toHaveLength(0);
  });

  it("una invitación no puede ser de dueño", async () => {
    const f = (await uno<{ family_id: string }>(`select family_id from family_members where profile_id = '${ana}'`)).family_id;
    await expect(
      db.exec(`insert into family_members (family_id, profile_id, role) values ('${f}', '${p(7)}', 'owner')`),
    ).rejects.toThrow();
  });
});

describe("pedir dinero", () => {
  const pedido = (pagador: string, monto: string) =>
    db.exec(`insert into payment_requests (code, collector_id, payer_id, amount_stroops, concept, expires_at)
             values (substr(md5(random()::text), 1, 10), '${ana}', '${pagador}', ${monto}, 'pasaje', now() + interval '1 day')`);

  it("un pedido es para otra persona, con monto, y se puede rechazar", async () => {
    await expect(pedido(ana, "100")).rejects.toThrow();
    await expect(pedido(carlos, "null")).rejects.toThrow();
    await pedido(carlos, "100");
    await db.exec(`update payment_requests set status = 'declined' where payer_id = '${carlos}'`);
    expect((await uno<{ status: string }>(`select status from payment_requests where payer_id = '${carlos}'`)).status).toBe("declined");
  });

  it("quien debe pagar lo ve; un tercero no", async () => {
    const ver = async (uid: string) => {
      await db.exec(`set test.uid = '${uid}'; set role authenticated;`);
      const r = await db.query(`select 1 from payment_requests where payer_id is not null`);
      await db.exec("reset role");
      return r.rows.length;
    };
    expect(await ver(carlos)).toBe(1);
    expect(await ver(ana)).toBe(1);
    expect(await ver(luis)).toBe(0);
  });
});
