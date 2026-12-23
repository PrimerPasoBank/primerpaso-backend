import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [ana, carlos, rosa] = [id(1), id(2), id(3)];

type Cambios = Partial<Record<"a" | "clave" | "hash" | "estado" | "monto", string>>;
const insertar = ({ a = carlos, clave = id(9), hash = "h1", estado = "pending", monto = "200000000" }: Cambios = {}) =>
  db.exec(
    `insert into transfers(sender_id, recipient_id, sender_address, recipient_address, amount_stroops, client_key, tx_hash, unsigned_xdr, expires_at, status, confirmed_at)
     values ('${ana}', '${a}', 'G${ana}', 'G${a}', ${monto}, '${clave}', '${hash}', 'xdr', now(), '${estado}', ${estado === "confirmed" ? "now()" : "null"})`,
  );
async function ve(persona: string): Promise<string[]> {
  await db.exec(`select set_config('test.uid', '${persona}', false); set role authenticated`);
  try {
    return (await db.query<{ tx_hash: string }>("select tx_hash from transfers order by tx_hash")).rows.map((r) => r.tx_hash);
  } finally { await db.exec("reset role"); }
}

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles values ('${ana}'), ('${carlos}'), ('${rosa}');
  `);
  await db.exec(readFileSync(new URL("../../supabase/migrations/0009_pagos.sql", import.meta.url), "utf8"));
  await insertar();
  await insertar({ clave: id(8), hash: "h2", estado: "confirmed" });
}, 30_000);
afterAll(async () => { await db.close(); });

it("la misma clave o el mismo hash no crean otro envío", async () => {
  await expect(insertar({ hash: "h3" })).rejects.toThrow("transfers_clave_key");
  await expect(insertar({ clave: id(7) })).rejects.toThrow("transfers_tx_hash_key");
});

it("rechaza montos en cero y envíos a uno mismo", async () => {
  await expect(insertar({ clave: id(6), hash: "h4", monto: "0" })).rejects.toThrow("amount_stroops");
  await expect(insertar({ clave: id(6), hash: "h4", a: ana })).rejects.toThrow("transfers_personas_distintas");
});

it("cada quien ve lo suyo, y quien recibe solo lo confirmado", async () => {
  expect(await ve(ana)).toEqual(["h1", "h2"]);
  expect(await ve(carlos)).toEqual(["h2"]);
  expect(await ve(rosa)).toEqual([]);
});

it("el navegador no puede escribir envíos", async () => {
  await db.exec("set role authenticated");
  try {
    await expect(db.exec("update transfers set status = 'failed'")).rejects.toThrow("permission denied");
    await expect(db.exec("delete from transfers")).rejects.toThrow("permission denied");
  } finally { await db.exec("reset role"); }
});
