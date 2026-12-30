import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos, luis] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");

type Resumen = { cobrado: number; pagos: number; abiertos: number; por_cobrar: number };
const resumen = async (perfil: string, desde: string, hasta: string) =>
  (await db.query<Resumen>(`select * from resumen_cobros('${perfil}', '${desde}', '${hasta}')`)).rows[0];

let n = 0;
async function cobro(de: string, monto: number | null, vence = "now() + interval '1 day'"): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into payment_requests (code, collector_id, amount_stroops, concept, expires_at, created_at)
     values ('Codigo${String(++n).padStart(4, "0")}', '${de}', ${monto ?? "null"}, 'almuerzo', ${vence}, now() - interval '2 days') returning id`,
  );
  return r.rows[0].id;
}

/** Envío confirmado de `de` a `para` en la fecha dada; paga el cobro si se indica. */
async function pago(de: string, para: string, monto: number, cuando: string, cobroId: string | null) {
  await db.exec(
    `insert into transfers (sender_id, recipient_id, sender_address, recipient_address, amount_stroops, client_key,
       tx_hash, unsigned_xdr, expires_at, payment_request_id, status, confirmed_at)
     values ('${de}', '${para}', 'G1', 'G2', ${monto}, gen_random_uuid(), md5(random()::text), 'xdr', now() + interval '1 hour',
       ${cobroId ? `'${cobroId}'` : "null"}, 'confirmed', '${cuando}')`,
  );
}

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles values ('${ana}'), ('${carlos}'), ('${luis}');
  `);
  for (const m of ["0009_pagos", "0012_cobros", "0014_envios_passkey"]) await db.exec(migracion(m));

  const almuerzo = await cobro(ana, 100);
  const vaquita = await cobro(ana, null);
  await pago(carlos, ana, 100, "2026-12-01 00:00-04", almuerzo);
  // Un segundo pago del mismo cobro también le llegó a Ana: cuenta.
  await pago(luis, ana, 100, "2026-12-15 12:00-04", almuerzo);
  await pago(luis, ana, 37, "2026-12-31 23:59-04", vaquita);
  // Fuera del mes, un envío que no paga un cobro y uno que Ana hizo.
  await pago(carlos, ana, 500, "2026-11-30 23:59-04", almuerzo);
  await pago(carlos, ana, 900, "2026-12-10 10:00-04", null);
  await pago(ana, carlos, 40, "2026-12-11 10:00-04", null);
  // Abiertos ahora: uno con monto, uno libre; el vencido no cuenta.
  await cobro(ana, 250);
  await cobro(ana, null);
  await cobro(ana, 999, "now() - interval '1 minute'");

  await db.exec(migracion("0033_resumen_cobros"));
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("suma lo que le pagaron por sus cobros en el mes, con los bordes en la hora de La Paz", async () => {
  expect(await resumen(ana, "2026-12-01 00:00-04", "2027-01-01 00:00-04")).toMatchObject({ cobrado: 237, pagos: 3 });
});

it("cuenta los cobros abiertos sin vencer y cuánto falta cobrar de los que tienen monto", async () => {
  expect(await resumen(ana, "2026-12-01 00:00-04", "2027-01-01 00:00-04")).toMatchObject({ abiertos: 4, por_cobrar: 350 });
});

it("sin cobros da ceros, no nulos, y solo la llama el servidor", async () => {
  expect(await resumen(luis, "2026-12-01 00:00-04", "2027-01-01 00:00-04")).toEqual({ cobrado: 0, pagos: 0, abiertos: 0, por_cobrar: 0 });
  await db.exec("set role authenticated");
  try {
    await expect(db.query(`select * from resumen_cobros('${ana}', now(), now())`)).rejects.toThrow(/permission denied/);
  } finally {
    await db.exec("reset role");
  }
});
