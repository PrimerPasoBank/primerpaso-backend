import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const [ana, luis] = [1, 2].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const migracion = readFileSync(new URL("../supabase/migrations/0031_resumen_movimientos.sql", import.meta.url), "utf8");
const resumen = async (perfil: string, desde: string, hasta: string) =>
  (await db.query<{ entro: number; salio: number; cantidad: number }>(`select * from resumen_movimientos('${perfil}', '${desde}', '${hasta}')`)).rows[0];

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table account_movements (event_id text, address text, profile_id uuid, direction text, amount_stroops bigint, occurred_at timestamptz, primary key (event_id, address));
    insert into account_movements values
      ('1', 'C', '${ana}', 'in',  100, '2026-11-30 23:59:59-04'),
      ('2', 'C', '${ana}', 'in',  250, '2026-12-01 00:00:00-04'),
      ('3', 'C', '${ana}', 'out',  70, '2026-12-15 12:00:00-04'),
      ('4', 'C', '${ana}', 'out',  30, '2026-12-31 23:59:59-04'),
      ('5', 'C', '${ana}', 'in',  999, '2027-01-01 00:00:00-04'),
      ('6', 'C', '${luis}', 'in', 500, '2026-12-10 00:00:00-04');
  `);
  await db.exec(migracion);
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("suma lo que entró y salió del mes, con los bordes del mes en la hora de La Paz", async () => {
  expect(await resumen(ana, "2026-12-01 00:00-04", "2027-01-01 00:00-04")).toEqual({ entro: 250, salio: 100, cantidad: 3 });
});

it("un mes sin movimientos da ceros, no nulos", async () => {
  expect(await resumen(ana, "2026-10-01 00:00-04", "2026-11-01 00:00-04")).toEqual({ entro: 0, salio: 0, cantidad: 0 });
});

it("no mezcla cuentas y solo la llama el servidor", async () => {
  expect(await resumen(luis, "2026-12-01 00:00-04", "2027-01-01 00:00-04")).toEqual({ entro: 500, salio: 0, cantidad: 1 });
  await db.exec("set role authenticated");
  await expect(db.query(`select * from resumen_movimientos('${ana}', now(), now())`)).rejects.toThrow(/permission denied/);
  await db.exec("reset role");
});
