import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const ana = "00000000-0000-4000-8000-000000000001";
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");
const C = "C" + "A".repeat(55);
const CLAVE = "04" + "ab".repeat(64);
const CRED = "credencial_de-prueba-123";
const wallet = (address: string, extra = "") =>
  db.exec(`insert into wallets (profile_id, address${extra ? ", kind, credential_id, public_key" : ""})
           values ('${ana}', '${address}'${extra})`);
const desafio = (challenge: string, purpose = "crear_cuenta", vence = "now() + interval '5 minutes'") =>
  db.exec(`insert into passkey_challenges (profile_id, challenge, purpose, expires_at)
           values ('${ana}', '${challenge}', '${purpose}', ${vence})`);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table profiles(id uuid primary key);
    insert into profiles values ('${ana}');
    create table wallets (
      id uuid default gen_random_uuid() primary key,
      profile_id uuid not null references profiles(id) on delete cascade,
      address text not null unique,
      sep10_verified_at timestamptz,
      is_primary boolean default true not null,
      created_at timestamptz default now() not null
    );
  `);
  await db.exec(migracion("0013_cuenta_contrato"));
}, 30_000);
afterAll(async () => { await db.close(); });

it("las wallets clásicas siguen funcionando sin datos de passkey", async () => {
  await wallet("G" + "A".repeat(55));
  const { rows } = await db.query<{ kind: string }>(`select kind from wallets`);
  expect(rows[0].kind).toBe("clasica");
});

it("una cuenta de contrato exige dirección C…, credencial y clave P-256", async () => {
  await expect(wallet("G" + "B".repeat(55), `, 'contrato', '${CRED}', '${CLAVE}'`)).rejects.toThrow("wallets_contrato_check");
  await expect(wallet(C, `, 'contrato', null, '${CLAVE}'`)).rejects.toThrow("wallets_contrato_check");
  await expect(wallet(C, `, 'contrato', '${CRED}', '04abc'`)).rejects.toThrow("wallets_contrato_check");
  await expect(wallet(C, `, 'otra', '${CRED}', '${CLAVE}'`)).rejects.toThrow("wallets_kind_check");
  await wallet(C, `, 'contrato', '${CRED}', '${CLAVE}'`);
});

it("una passkey no puede quedar en dos cuentas", async () => {
  await expect(wallet("C" + "B".repeat(55), `, 'contrato', '${CRED}', '${CLAVE}'`)).rejects.toThrow("wallets_credential_id_key");
});

it("los desafíos son únicos, con propósito conocido y vencimiento futuro", async () => {
  await desafio("desafio-1");
  await expect(desafio("desafio-1")).rejects.toThrow("passkey_challenges_challenge_key");
  await expect(desafio("desafio-2", "otro")).rejects.toThrow("passkey_challenges_purpose_check");
  await expect(desafio("desafio-3", "crear_cuenta", "now() - interval '1 minute'")).rejects.toThrow("passkey_challenges_vence_check");
});

it("usar un desafío lo borra: el segundo intento no encuentra nada", async () => {
  await desafio("desafio-unico");
  const usar = () =>
    db.query(`delete from passkey_challenges where challenge = 'desafio-unico' and profile_id = '${ana}'
              and purpose = 'crear_cuenta' and expires_at > now() returning id`);
  expect((await usar()).rows).toHaveLength(1);
  expect((await usar()).rows).toHaveLength(0);
});
