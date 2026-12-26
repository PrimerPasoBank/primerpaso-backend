import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, carlos, luis] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = readFileSync(new URL("../supabase/migrations/0021_movimientos_un_viaje.sql", import.meta.url), "utf8");
type Fila = { event_id: string; envio_nombre: string | null; envio_nota: string | null; hay_envio: boolean; es_apertura: boolean; es_cuota: boolean; garantia_tipo: string | null };
const pagina = async (perfil: string, antes: string | null = null, limite = 20) =>
  (await db.query<Fila>(`select * from movimientos_de('${perfil}', ${antes ? `'${antes}'` : "null"}, ${limite})`)).rows;

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table profiles (id uuid primary key, full_name text, handle text);
    create table account_movements (event_id text, address text, profile_id uuid, direction text, counterparty text, amount_stroops bigint, tx_hash text, occurred_at timestamptz default now(), primary key (event_id, address));
    create table transfers (id serial primary key, sender_id uuid, recipient_id uuid, tx_hash text unique, note text);
    create table loans (id serial primary key, opened_tx_hash text);
    create table payments (id serial primary key, tx_hash text unique);
    create table collateral_events (id serial primary key, tx_hash text, type text);
    insert into profiles values ('${ana}', 'Ana Rojas', 'ana'), ('${carlos}', '  ', 'carlos'), ('${luis}', 'Luis', 'luis');
    insert into account_movements (event_id, address, profile_id, direction, amount_stroops, tx_hash) values
      ('0001', 'CANA', '${ana}', 'in', 100, 'h-envio'),
      ('0002', 'CANA', '${ana}', 'in', 900, 'h-prestamo'),
      ('0003', 'CANA', '${ana}', 'out', 50, 'h-cuota'),
      ('0004', 'CANA', '${ana}', 'out', 30, 'h-garantia'),
      ('0005', 'CANA', '${ana}', 'in', 10, 'h-ajeno'),
      ('0001', 'CCARLOS', '${carlos}', 'out', 100, 'h-envio');
    insert into transfers (sender_id, recipient_id, tx_hash, note) values
      ('${carlos}', '${ana}', 'h-envio', 'almuerzo'),
      ('${luis}', '${carlos}', 'h-ajeno', 'no es de ana');
    insert into loans (opened_tx_hash) values ('h-prestamo');
    insert into payments (tx_hash) values ('h-cuota');
    insert into collateral_events (tx_hash, type) values ('h-garantia', 'deposited');
  `);
  await db.exec(migracion);
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("trae cada movimiento con su contexto, del más nuevo al más viejo", async () => {
  const p = await pagina(ana);
  expect(p.map((f) => f.event_id)).toEqual(["0005", "0004", "0003", "0002", "0001"]);
  const por = Object.fromEntries(p.map((f) => [f.event_id, f]));
  // Carlos no tiene nombre: se muestra su @usuario. La nota viaja con el envío.
  expect(por["0001"]).toMatchObject({ hay_envio: true, envio_nombre: "@carlos", envio_nota: "almuerzo" });
  expect(por["0002"]).toMatchObject({ es_apertura: true, hay_envio: false });
  expect(por["0003"]).toMatchObject({ es_cuota: true });
  expect(por["0004"]).toMatchObject({ garantia_tipo: "deposited" });
  // Un envío entre otras personas con el mismo hash no se le muestra a Ana.
  expect(por["0005"]).toMatchObject({ hay_envio: false, envio_nombre: null, envio_nota: null });
});

it("quien envió ve el nombre de quien recibió", async () => {
  expect((await pagina(carlos))[0]).toMatchObject({ envio_nombre: "Ana Rojas", envio_nota: "almuerzo" });
});

it("pagina con cursor y trae una fila de más para saber si hay otra página", async () => {
  expect((await pagina(ana, null, 2)).map((f) => f.event_id)).toEqual(["0005", "0004", "0003"]);
  expect((await pagina(ana, "0003", 2)).map((f) => f.event_id)).toEqual(["0002", "0001"]);
  expect(await pagina(ana, "0001")).toEqual([]);
});

it("no devuelve más de 101 filas aunque se pida más, y solo la llama el servidor", async () => {
  await db.exec(`insert into account_movements (event_id, address, profile_id, direction, amount_stroops, tx_hash)
                 select lpad(n::text, 4, '0') || 'x', 'CLUIS', '${luis}', 'in', 1, 'h' || n from generate_series(1, 150) n`);
  expect(await pagina(luis, null, 5000)).toHaveLength(101);
  await db.exec("set role authenticated");
  await expect(db.query(`select * from movimientos_de('${ana}')`)).rejects.toThrow(/permission denied/);
  await db.exec("reset role");
});
