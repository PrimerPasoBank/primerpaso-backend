import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos, luis] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = readFileSync(new URL("../supabase/migrations/0032_movimiento_detalle.sql", import.meta.url), "utf8");
const detalle = async (perfil: string, evento: string) => (await db.query<Record<string, unknown>>(`select * from movimiento_detalle('${perfil}', '${evento}')`)).rows;

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table profiles (id uuid primary key, full_name text, handle text);
    create table account_movements (event_id text, address text, profile_id uuid, direction text, counterparty text, amount_stroops bigint, tx_hash text, occurred_at timestamptz default now(), primary key (event_id, address));
    create table transfers (id uuid primary key, sender_id uuid, recipient_id uuid, tx_hash text unique, note text);
    create table loans (id serial primary key, opened_tx_hash text);
    create table payments (id serial primary key, tx_hash text unique);
    create table collateral_events (id serial primary key, tx_hash text, type text);
    insert into profiles values ('${ana}', 'Ana Rojas', 'ana'), ('${carlos}', 'Carlos Mamani', 'carlos'), ('${luis}', 'Luis', 'luis');
    insert into account_movements (event_id, address, profile_id, direction, counterparty, amount_stroops, tx_hash) values
      ('0001', 'CANA', '${ana}', 'in', 'GCARLOS', 100, 'h-envio'),
      ('0002', 'CANA', '${ana}', 'out', 'CLOAN', 50, 'h-cuota'),
      ('0001', 'CCARLOS', '${carlos}', 'out', 'CANA', 100, 'h-envio');
    insert into transfers values ('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', '${carlos}', '${ana}', 'h-envio', 'almuerzo');
    insert into payments (tx_hash) values ('h-cuota');
  `);
  await db.exec(migracion);
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("trae el movimiento con el envío, el nombre y el @usuario de la otra persona", async () => {
  expect(await detalle(ana, "0001")).toEqual([
    expect.objectContaining({ amount_stroops: 100, envio_id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", envio_nombre: "Carlos Mamani", envio_handle: "carlos", envio_nota: "almuerzo", hay_envio: true }),
  ]);
  expect((await detalle(carlos, "0001"))[0]).toMatchObject({ envio_nombre: "Ana Rojas", envio_handle: "ana", direction: "out" });
});

it("una cuota trae su contexto y ningún envío", async () => {
  expect((await detalle(ana, "0002"))[0]).toMatchObject({ es_cuota: true, hay_envio: false, envio_id: null });
});

it("el movimiento de otra persona, o uno que no existe, no devuelve nada", async () => {
  expect(await detalle(luis, "0001")).toEqual([]);
  expect(await detalle(carlos, "0002")).toEqual([]);
  expect(await detalle(ana, "9999")).toEqual([]);
});

it("solo la llama el servidor", async () => {
  await db.exec("set role authenticated");
  await expect(detalle(ana, "0001")).rejects.toThrow(/permission denied/);
  await db.exec("reset role");
});
