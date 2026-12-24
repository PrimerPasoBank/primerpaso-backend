import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos] = [1, 2].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");
let n = 0;
const envio = (campos: string, valores: string) =>
  db.exec(`insert into transfers (sender_id, recipient_id, sender_address, recipient_address, amount_stroops, client_key, expires_at, ${campos})
           values ('${ana}', '${carlos}', 'CANA', 'GCARLOS', 100, '00000000-0000-4000-9000-00000000000${++n}', now() + interval '30 minutes', ${valores})`);
const passkey = (nonce: string, extra = "") => envio(`func_xdr, auth_xdr, auth_nonce, auth_expiration_ledger${extra ? ", tx_hash" : ""}`, `'f', 'a', '${nonce}', 1000${extra}`);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles values ('${ana}'), ('${carlos}');
  `);
  await db.exec(migracion("0009_pagos"));
  await db.exec(migracion("0014_envios_passkey"));
}, 30_000);
afterAll(async () => { await db.close(); });

it("los envíos clásicos siguen igual", async () => {
  await envio("tx_hash, unsigned_xdr", "'hash-1', 'xdr'");
  await expect(envio("unsigned_xdr", "'xdr'")).rejects.toThrow("transfers_forma_check");
});

it("un envío con passkey guarda función, autorización y nonce, sin hash todavía", async () => {
  await passkey("1");
  await expect(envio("func_xdr, auth_xdr, auth_expiration_ledger", "'f', 'a', 1000")).rejects.toThrow("transfers_forma_check");
  await expect(envio("func_xdr, auth_xdr, auth_nonce, auth_expiration_ledger, unsigned_xdr, tx_hash", "'f', 'a', '9', 1000, 'xdr', 'h'")).rejects.toThrow("transfers_forma_check");
});

it("el mismo nonce no puede estar en dos envíos de la misma cuenta", async () => {
  await expect(passkey("1")).rejects.toThrow("transfers_auth_nonce_key");
});

it("no se confirma sin hash", async () => {
  await passkey("2");
  await expect(db.exec(`update transfers set status = 'confirmed', confirmed_at = now() where auth_nonce = '2'`)).rejects.toThrow("transfers_confirmado_hash");
  await db.exec(`update transfers set tx_hash = 'hash-2' where auth_nonce = '2'`);
  await db.exec(`update transfers set status = 'confirmed', confirmed_at = now() where auth_nonce = '2'`);
});
