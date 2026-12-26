import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos] = [1, 2].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = readFileSync(new URL("../supabase/migrations/0020_sesion_un_viaje.sql", import.meta.url), "utf8");
const sesion = async (id: string) => (await db.query<{ s: Record<string, unknown> }>(`select sesion_de('${id}') as s`)).rows[0].s;

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table profiles (id uuid primary key, full_name text, handle text, role text default 'personal', frozen_at timestamptz);
    create table student_profiles (profile_id uuid primary key, university text);
    create table kyc_submissions (id serial primary key, profile_id uuid, status text, rejection_reason text, created_at timestamptz default now());
    create table wallets (id serial primary key, profile_id uuid, address text, is_primary boolean default false);
    insert into profiles (id, full_name, handle) values ('${ana}', 'Ana Rojas', 'ana'), ('${carlos}', null, null);
    insert into student_profiles values ('${ana}', 'UMSA');
    insert into kyc_submissions (profile_id, status, rejection_reason, created_at) values
      ('${ana}', 'rejected', 'Foto borrosa', now() - interval '2 days'),
      ('${ana}', 'pending', null, now());
    insert into wallets (profile_id, address, is_primary) values ('${ana}', 'GVIEJA', false), ('${ana}', 'CANA', true);
  `);
  await db.exec(migracion);
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("trae perfil, estudiante, el último KYC y la wallet principal en una sola consulta", async () => {
  expect(await sesion(ana)).toEqual({
    perfil: { full_name: "Ana Rojas", handle: "ana", role: "personal", frozen_at: null },
    estudiante: { profile_id: ana, university: "UMSA" },
    kyc: { status: "pending", rejection_reason: null },
    wallet: "CANA",
  });
});

it("lo que falta llega como null, sin error", async () => {
  expect(await sesion(carlos)).toEqual({
    perfil: { full_name: null, handle: null, role: "personal", frozen_at: null },
    estudiante: null,
    kyc: null,
    wallet: null,
  });
  expect((await sesion("00000000-0000-4000-8000-000000000009")).perfil).toBeNull();
});

it("solo la puede llamar el servidor", async () => {
  await db.exec("set role authenticated");
  await expect(db.query(`select sesion_de('${ana}')`)).rejects.toThrow(/permission denied/);
  await db.exec("reset role");
});
