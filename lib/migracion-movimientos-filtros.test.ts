import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos] = [1, 2].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const leer = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");

type Filtros = { antes?: string; limite?: number; direccion?: "in" | "out"; credito?: boolean; texto?: string; monto?: number; desde?: string; hasta?: string };
const lit = (v: unknown) => (v === undefined ? "null" : typeof v === "string" ? `'${v.replace(/'/g, "''")}'` : String(v));
const ids = async (perfil: string, f: Filtros = {}) =>
  (
    await db.query<{ event_id: string }>(
      `select event_id from movimientos_de('${perfil}', ${lit(f.antes)}, ${f.limite ?? 20}, ${lit(f.direccion)}, ${f.credito ?? false}, ${lit(f.texto)}, ${lit(f.monto)}, ${lit(f.desde)}, ${lit(f.hasta)})`,
    )
  ).rows.map((r) => r.event_id);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table profiles (id uuid primary key, full_name text, handle text);
    create table account_movements (event_id text, address text, profile_id uuid, direction text, counterparty text, amount_stroops bigint, tx_hash text, occurred_at timestamptz, primary key (event_id, address));
    create table transfers (id serial primary key, sender_id uuid, recipient_id uuid, tx_hash text unique, note text);
    create table loans (id serial primary key, opened_tx_hash text);
    create table payments (id serial primary key, tx_hash text unique);
    create table collateral_events (id serial primary key, tx_hash text, type text);
    insert into profiles values ('${ana}', 'Ana Rojas', 'ana'), ('${carlos}', 'Carlos Mamani', 'carlos');
    insert into account_movements (event_id, address, profile_id, direction, amount_stroops, tx_hash, counterparty, occurred_at) values
      ('0001', 'CANA', '${ana}', 'in',  100000000, 'h-envio',    'GCARLOS', '2026-11-30 23:30-04'),
      ('0002', 'CANA', '${ana}', 'in',  900000000, 'h-prestamo', 'CLOAN',   '2026-12-01 09:00-04'),
      ('0003', 'CANA', '${ana}', 'out',  50000000, 'h-cuota',    'CLOAN',   '2026-12-05 10:00-04'),
      ('0004', 'CANA', '${ana}', 'out',  30000000, 'h-garantia', 'CLOAN',   '2026-12-06 10:00-04'),
      ('0005', 'CANA', '${ana}', 'in',   10000000, 'h-ajeno',    'GEXTERNA100', '2026-12-07 10:00-04'),
      ('0006', 'CANA', '${ana}', 'out', 100000000, 'h-envio2',   'GCARLOS', '2026-12-08 10:00-04');
    insert into transfers (sender_id, recipient_id, tx_hash, note) values
      ('${carlos}', '${ana}', 'h-envio', 'Almuerzo 100%'),
      ('${ana}', '${carlos}', 'h-envio2', 'pasaje');
    insert into loans (opened_tx_hash) values ('h-prestamo');
    insert into payments (tx_hash) values ('h-cuota');
    insert into collateral_events (tx_hash, type) values ('h-garantia', 'deposited');
  `);
  // Primero la versión de tres parámetros, como está desplegada; después la nueva.
  await db.exec(leer("0021_movimientos_un_viaje"));
  await db.exec(leer("0030_movimientos_filtros"));
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("sin filtros devuelve lo mismo que antes, también con la llamada de tres parámetros", async () => {
  expect(await ids(ana)).toEqual(["0006", "0005", "0004", "0003", "0002", "0001"]);
  const viejo = await db.query<{ event_id: string }>(`select event_id from movimientos_de('${ana}', null, 2)`);
  expect(viejo.rows.map((r) => r.event_id)).toEqual(["0006", "0005", "0004"]);
});

it("filtra por dirección y por lo del crédito", async () => {
  expect(await ids(ana, { direccion: "in" })).toEqual(["0005", "0002", "0001"]);
  expect(await ids(ana, { direccion: "out" })).toEqual(["0006", "0004", "0003"]);
  expect(await ids(ana, { credito: true })).toEqual(["0004", "0003", "0002"]);
  expect(await ids(ana, { credito: true, direccion: "out" })).toEqual(["0004", "0003"]);
});

it("busca por nombre, nota o cuenta sin distinguir mayúsculas, y por monto exacto", async () => {
  expect(await ids(ana, { texto: "carlos" })).toEqual(["0006", "0001"]);
  expect(await ids(ana, { texto: "PASAJE" })).toEqual(["0006"]);
  expect(await ids(ana, { texto: "gexterna" })).toEqual(["0005"]);
  expect(await ids(ana, { monto: 50000000 })).toEqual(["0003"]);
  // Con texto y monto alcanza con que coincida uno.
  expect(await ids(ana, { texto: "pasaje", monto: 10000000 })).toEqual(["0006", "0005"]);
});

it("lo que escribe la persona no funciona como patrón", async () => {
  expect(await ids(ana, { texto: "100%" })).toEqual(["0001"]);
  expect(await ids(ana, { texto: "%" })).toEqual(["0001"]);
  expect(await ids(ana, { texto: "_" })).toEqual([]);
  expect(await ids(ana, { texto: "o'brien" })).toEqual([]);
});

it("filtra por rango de fechas [desde, hasta)", async () => {
  expect(await ids(ana, { desde: "2026-12-01 00:00-04", hasta: "2027-01-01 00:00-04" })).toEqual(["0006", "0005", "0004", "0003", "0002"]);
  expect(await ids(ana, { hasta: "2026-12-01 09:00-04" })).toEqual(["0001"]);
});

it("pagina con cursor también con filtros, y no mezcla cuentas", async () => {
  expect(await ids(ana, { direccion: "in", limite: 1 })).toEqual(["0005", "0002"]);
  expect(await ids(ana, { direccion: "in", limite: 1, antes: "0002" })).toEqual(["0001"]);
  expect(await ids(carlos)).toEqual([]);
});

it("solo la llama el servidor", async () => {
  await db.exec("set role authenticated");
  await expect(db.query(`select * from movimientos_de('${ana}')`)).rejects.toThrow(/permission denied/);
  await db.exec("reset role");
});
