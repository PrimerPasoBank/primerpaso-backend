import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const p = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");
const uso = async (desde: string, hasta: string) =>
  (await db.query<{ familias: number; activas: number }>(`select * from uso_familias('${desde}', '${hasta}')`)).rows[0];

async function familia(dueno: string, ...otros: string[]): Promise<string> {
  const { id } = (await db.query<{ id: string }>(`select crear_familia('${dueno}', 'Familia') as id`)).rows[0];
  for (const o of otros) {
    await db.exec(`insert into family_members (family_id, profile_id, invited_by) values ('${id}', '${o}', '${dueno}')`);
    await db.query(`select aceptar_familia('${id}', '${o}')`);
  }
  return id;
}

async function envio(de: string, para: string, cuando: string, estado = "confirmed") {
  await db.exec(
    `insert into transfers (sender_id, recipient_id, sender_address, recipient_address, amount_stroops, client_key,
       tx_hash, unsigned_xdr, expires_at, status, confirmed_at)
     values ('${de}', '${para}', 'G1', 'G2', 100, gen_random_uuid(), md5(random()::text), 'xdr', now() + interval '1 hour',
       '${estado}', ${estado === "confirmed" ? `'${cuando}'` : "null"})`,
  );
}

let n = 0;
async function pedido(de: string, para: string, cuando: string) {
  await db.exec(
    `insert into payment_requests (code, collector_id, payer_id, amount_stroops, concept, expires_at, created_at)
     values ('Pedido${String(++n).padStart(4, "0")}', '${de}', '${para}', 100, 'pasaje', '${cuando}'::timestamptz + interval '7 days', '${cuando}')`,
  );
}

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles select ('00000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid from generate_series(1, 12) n;
  `);
  for (const m of ["0009_pagos", "0012_cobros", "0014_envios_passkey", "0018_familia", "0035_uso_familias"]) await db.exec(migracion(m));
}, 30_000);
afterAll(async () => {
  await db.close();
});

const DIC = ["2026-12-01T04:00:00Z", "2027-01-01T04:00:00Z"] as const;

it("sin familias, cero de cero", async () => {
  expect(await uso(...DIC)).toEqual({ familias: 0, activas: 0 });
});

it("una familia está activa en el mes si sus miembros se enviaron dinero o se pidieron", async () => {
  await familia(p(1), p(2)); // se envían en diciembre
  await familia(p(3), p(4)); // se piden en diciembre
  await familia(p(5), p(6)); // solo en noviembre
  await familia(p(7), p(8)); // envío a alguien de fuera
  await familia(p(9), p(10)); // envío que no se confirmó
  await envio(p(1), p(2), "2026-12-10T12:00:00Z");
  await pedido(p(4), p(3), "2026-12-15T12:00:00Z");
  await envio(p(5), p(6), "2026-11-20T12:00:00Z");
  await envio(p(7), p(11), "2026-12-10T12:00:00Z");
  await envio(p(9), p(10), "2026-12-10T12:00:00Z", "failed");

  expect(await uso(...DIC)).toEqual({ familias: 5, activas: 2 });
  expect(await uso("2026-11-01T04:00:00Z", "2026-12-01T04:00:00Z")).toEqual({ familias: 5, activas: 1 });
});

it("solo la ejecuta el servidor", async () => {
  await db.exec("set role authenticated");
  await expect(uso(...DIC)).rejects.toThrow(/permission denied/);
  await db.exec("reset role");
});
