import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos, luis] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");

async function cobro(code: string): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into payment_requests (code, collector_id, amount_stroops, concept, expires_at)
     values ('${code}', '${ana}', 100, 'almuerzo', now() + interval '1 day') returning id`,
  );
  return r.rows[0].id;
}

/** Envío pendiente de `de` a Ana que paga el cobro. */
async function pago(de: string, cobroId: string, clave: string): Promise<string> {
  const r = await db.query<{ id: string }>(
    `insert into transfers (sender_id, recipient_id, sender_address, recipient_address, amount_stroops, client_key,
       tx_hash, unsigned_xdr, expires_at, payment_request_id)
     values ('${de}', '${ana}', 'G${de}', 'G${ana}', 100, gen_random_uuid(), encode(sha256('${clave}'::bytea), 'hex'), 'xdr', now() + interval '1 hour', '${cobroId}')
     returning id`,
  );
  return r.rows[0].id;
}

const estado = async (id: string) =>
  (await db.query<{ status: string; transfer_id: string | null; pagado: boolean }>(
    `select status, transfer_id, paid_at is not null as pagado from payment_requests where id = '${id}'`,
  )).rows[0];

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles values ('${ana}'), ('${carlos}'), ('${luis}');
  `);
  for (const m of ["0009_pagos", "0012_cobros", "0014_envios_passkey", "0015_cobro_pagado"]) await db.exec(migracion(m));
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("el primer envío confirmado cierra el cobro; un segundo pago no lo cambia", async () => {
  const id = await cobro("Pagado0001");
  const primero = await pago(carlos, id, "c1");
  const segundo = await pago(luis, id, "c2");
  expect(await estado(id)).toEqual({ status: "open", transfer_id: null, pagado: false });

  await db.exec(`update transfers set status = 'confirmed', confirmed_at = now() where id = '${primero}'`);
  expect(await estado(id)).toEqual({ status: "paid", transfer_id: primero, pagado: true });

  await db.exec(`update transfers set status = 'confirmed', confirmed_at = now() where id = '${segundo}'`);
  expect(await estado(id)).toEqual({ status: "paid", transfer_id: primero, pagado: true });
});

it("un envío fallido no cierra el cobro", async () => {
  const id = await cobro("Fallido001");
  const envio = await pago(carlos, id, "c3");
  await db.exec(`update transfers set status = 'failed' where id = '${envio}'`);
  expect(await estado(id)).toEqual({ status: "open", transfer_id: null, pagado: false });
});

it("un cobro cancelado no pasa a pagado aunque llegue un pago", async () => {
  const id = await cobro("Cancelado1");
  const envio = await pago(carlos, id, "c4");
  await db.exec(`update payment_requests set status = 'cancelled' where id = '${id}'`);
  await db.exec(`update transfers set status = 'confirmed', confirmed_at = now() where id = '${envio}'`);
  expect((await estado(id)).status).toBe("cancelled");
});

it("los clientes no pueden ejecutar la función del cierre", async () => {
  await db.exec(`select set_config('test.uid', '${carlos}', false); set role authenticated`);
  try {
    await expect(db.exec("select public.cerrar_cobro_pagado()")).rejects.toThrow();
  } finally {
    await db.exec("reset role");
  }
});
