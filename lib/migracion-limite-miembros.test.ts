import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const p = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const [ana, carlos, luis] = [1, 2, 3].map(p);
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");
const uno = async <T>(sql: string) => (await db.query<T>(sql)).rows[0];

let n = 0;
async function pedido(de: string, para: string, monto: number, cuando: string, estado = "open") {
  // Un pedido pagado lleva el envío que lo pagó.
  const envio =
    estado === "paid"
      ? (await uno<{ id: string }>(
          `insert into transfers (sender_id, recipient_id, sender_address, recipient_address, amount_stroops, client_key, tx_hash, unsigned_xdr, expires_at)
           values ('${para}', '${de}', 'G1', 'G2', ${monto}, gen_random_uuid(), md5(random()::text), 'xdr', now() + interval '1 hour') returning id`,
        )).id
      : null;
  await db.exec(
    `insert into payment_requests (code, collector_id, payer_id, amount_stroops, concept, expires_at, created_at, status, transfer_id, paid_at)
     values ('Pedido${String(++n).padStart(4, "0")}', '${de}', '${para}', ${monto}, 'pasaje', '${cuando}'::timestamptz + interval '30 days', '${cuando}', '${estado}',
       ${envio ? `'${envio}', '${cuando}'` : "null, null"})`,
  );
}
const delMes = async (perfil: string, desde: string) =>
  Number((await uno<{ total: string }>(`select pedido_del_mes('${perfil}', '${desde}') as total`)).total);

let familia = "";
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles values ('${ana}'), ('${carlos}'), ('${luis}');
  `);
  for (const m of ["0009_pagos", "0012_cobros", "0018_familia", "0038_limite_miembros"]) await db.exec(migracion(m));
  familia = (await uno<{ id: string }>(`select crear_familia('${ana}', 'Rojas') as id`)).id;
  await db.exec(`insert into family_members (family_id, profile_id, invited_by) values ('${familia}', '${carlos}', '${ana}')`);
  await db.query(`select aceptar_familia('${familia}', '${carlos}')`);
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("un miembro empieza sin límite y el dueño le pone uno mayor a cero", async () => {
  const limite = async () => (await uno<{ monthly_limit_stroops: string | null }>(`select monthly_limit_stroops from family_members where profile_id = '${carlos}'`)).monthly_limit_stroops;
  expect(await limite()).toBeNull();
  await db.exec(`update family_members set monthly_limit_stroops = 500000000 where profile_id = '${carlos}'`);
  expect(Number(await limite())).toBe(500_000_000);
  await expect(db.exec(`update family_members set monthly_limit_stroops = 0 where profile_id = '${carlos}'`)).rejects.toThrow();
});

it("lo pedido en el mes suma los pedidos abiertos y pagados desde el inicio del mes", async () => {
  const DIC = "2026-12-01T04:00:00Z";
  await pedido(carlos, ana, 100, "2026-12-05T12:00:00Z");
  await pedido(carlos, ana, 200, "2026-12-06T12:00:00Z", "paid");
  await pedido(carlos, ana, 400, "2026-12-07T12:00:00Z", "declined"); // rechazado: no cuenta
  await pedido(carlos, ana, 800, "2026-12-08T12:00:00Z", "cancelled"); // cancelado: no cuenta
  await pedido(carlos, ana, 1600, "2026-11-30T12:00:00Z"); // mes anterior
  await pedido(ana, carlos, 3200, "2026-12-05T12:00:00Z"); // lo pidió otra persona
  expect(await delMes(carlos, DIC)).toBe(300);
  expect(await delMes(luis, DIC)).toBe(0);
});

it("solo la ejecuta el servidor", async () => {
  await db.exec("set role authenticated");
  await expect(db.query(`select pedido_del_mes('${carlos}', now())`)).rejects.toThrow(/permission denied/);
  await db.exec("reset role");
});
