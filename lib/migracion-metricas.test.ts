import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos, op] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create type user_role as enum ('student', 'guarantor', 'operator', 'admin', 'personal');
    create table profiles (id uuid primary key, handle text, role user_role not null default 'personal',
                           frozen_at timestamptz, created_at timestamptz not null default now());
    create table wallets (profile_id uuid references profiles(id), address text, is_primary boolean default true, kind text default 'clasica');
    create table transfers (id uuid primary key default gen_random_uuid(), status text, amount_stroops bigint, confirmed_at timestamptz);
    create table payment_requests (id uuid primary key default gen_random_uuid(), status text default 'open', created_at timestamptz default now(), paid_at timestamptz);
    insert into profiles (id, handle, role, frozen_at, created_at) values
      ('${ana}', 'ana', 'personal', null, '2026-12-01 15:00Z'),
      ('${carlos}', null, 'student', now(), '2026-12-02 15:00Z'),
      ('${op}', null, 'operator', null, '2026-12-02 15:00Z');
    insert into wallets values ('${ana}', 'C1', true, 'contrato'), ('${carlos}', 'G1', true, 'clasica');
    -- 1 de diciembre 23:30 en La Paz es 2 de diciembre 03:30 UTC.
    insert into transfers (status, amount_stroops, confirmed_at) values
      ('confirmed', 100, '2026-12-02 03:30Z'),
      ('confirmed', 50, '2026-12-02 15:00Z'),
      ('pending', 999, null),
      ('failed', 999, '2026-12-02 15:00Z');
    insert into payment_requests (status, created_at, paid_at) values
      ('paid', '2026-12-02 14:00Z', '2026-12-02 15:00Z'), ('open', '2026-12-02 16:00Z', null);
  `);
  await db.exec(migracion("0017_metricas"));
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("cuenta por día en hora de Bolivia, solo envíos confirmados y sin el equipo en las altas", async () => {
  const { rows } = await db.query(`select dia::text, envios, volumen_stroops::int v, cobros_creados, cobros_pagados, altas
                                     from metricas_por_dia('2026-11-30Z')`);
  expect(rows).toEqual([
    { dia: "2026-12-01", envios: 1, v: 100, cobros_creados: 0, cobros_pagados: 0, altas: 1 },
    { dia: "2026-12-02", envios: 1, v: 50, cobros_creados: 2, cobros_pagados: 1, altas: 1 },
  ]);
});

it("los totales de clientes dicen en qué punto del alta está cada uno", async () => {
  const { rows } = await db.query(`select * from metricas_clientes()`);
  expect(rows).toEqual([{ clientes: 2, con_usuario: 1, con_passkey: 1, congeladas: 1 }]);
});

it("los clientes no pueden pedir métricas", async () => {
  await db.exec("set role authenticated");
  try {
    await expect(db.query(`select * from metricas_clientes()`)).rejects.toThrow("permission denied");
  } finally {
    await db.exec("reset role");
  }
});
