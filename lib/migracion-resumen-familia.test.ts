import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const p = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const [ana, carlos, luis, rosa] = [1, 2, 3, 4].map(p);
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");
const uno = async <T>(sql: string) => (await db.query<T>(sql)).rows[0];

type Resumen = { envios: number; movido: string; pedidos: number; pagados: number; rechazados: number };
const resumen = async (f: string, desde: string, hasta: string) => {
  const r = await uno<Resumen>(`select * from resumen_familia('${f}', '${desde}', '${hasta}')`);
  return { ...r, movido: Number(r.movido) };
};

async function envio(de: string, para: string, monto: number, cuando: string, estado = "confirmed"): Promise<string> {
  return (
    await uno<{ id: string }>(
      `insert into transfers (sender_id, recipient_id, sender_address, recipient_address, amount_stroops, client_key,
         tx_hash, unsigned_xdr, expires_at, status, confirmed_at)
       values ('${de}', '${para}', 'G1', 'G2', ${monto}, gen_random_uuid(), md5(random()::text), 'xdr', now() + interval '1 hour',
         '${estado}', ${estado === "confirmed" ? `'${cuando}'` : "null"}) returning id`,
    )
  ).id;
}
let n = 0;
async function pedido(de: string, para: string, cuando: string, estado = "open") {
  const pago = estado === "paid" ? await envio(para, de, 100, cuando) : null;
  await db.exec(
    `insert into payment_requests (code, collector_id, payer_id, amount_stroops, concept, expires_at, created_at, status, transfer_id, paid_at)
     values ('Pedido${String(++n).padStart(4, "0")}', '${de}', '${para}', 100, 'pasaje', '${cuando}'::timestamptz + interval '7 days', '${cuando}', '${estado}',
       ${pago ? `'${pago}', '${cuando}'` : "null, null"})`,
  );
}

let f = "";
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles values ('${ana}'), ('${carlos}'), ('${luis}'), ('${rosa}');
  `);
  for (const m of ["0009_pagos", "0012_cobros", "0014_envios_passkey", "0018_familia", "0039_resumen_familia"]) await db.exec(migracion(m));
  f = (await uno<{ id: string }>(`select crear_familia('${ana}', 'Rojas') as id`)).id;
  for (const x of [carlos, luis]) {
    await db.exec(`insert into family_members (family_id, profile_id, invited_by) values ('${f}', '${x}', '${ana}')`);
    await db.query(`select aceptar_familia('${f}', '${x}')`);
  }
}, 30_000);
afterAll(async () => {
  await db.close();
});

const DIC = ["2026-12-01T04:00:00Z", "2027-01-01T04:00:00Z"] as const;

it("suma lo que se movió entre miembros en el mes y cuenta los pedidos por estado", async () => {
  await envio(ana, carlos, 1000, "2026-12-05T12:00:00Z");
  await envio(carlos, luis, 500, "2026-12-06T12:00:00Z");
  await envio(ana, rosa, 9999, "2026-12-07T12:00:00Z"); // a alguien de fuera: no cuenta
  await envio(ana, carlos, 7777, "2026-12-08T12:00:00Z", "failed"); // no salió: no cuenta
  await envio(ana, carlos, 3333, "2026-11-30T12:00:00Z"); // mes anterior
  await pedido(carlos, ana, "2026-12-10T12:00:00Z", "paid"); // su pago (100) también es un envío entre miembros
  await pedido(luis, ana, "2026-12-11T12:00:00Z", "declined");
  await pedido(luis, carlos, "2026-12-12T12:00:00Z");
  expect(await resumen(f, ...DIC)).toEqual({ envios: 3, movido: 1600, pedidos: 3, pagados: 1, rechazados: 1 });
});

it("un mes sin movimiento da ceros", async () => {
  expect(await resumen(f, "2026-10-01T04:00:00Z", "2026-11-01T04:00:00Z")).toEqual({ envios: 0, movido: 0, pedidos: 0, pagados: 0, rechazados: 0 });
});

it("solo la ejecuta el servidor", async () => {
  await db.exec("set role authenticated");
  await expect(db.query(`select * from resumen_familia('${f}', now(), now())`)).rejects.toThrow(/permission denied/);
  await db.exec("reset role");
});
