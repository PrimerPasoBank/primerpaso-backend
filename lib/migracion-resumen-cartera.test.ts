import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create type revenue_type as enum ('interest', 'origination', 'late_fee', 'yield_share');
    create type loan_status as enum ('active', 'repaid', 'defaulted', 'liquidated', 'cancelled');
    create table platform_revenue (type revenue_type not null, amount_usd numeric(20,7) not null);
    create table loans (loan_contract_id text not null, status loan_status not null, principal numeric(20,7) not null, outstanding numeric(20,7) not null);
    insert into platform_revenue values ('interest', 10.5), ('interest', 4.5), ('origination', 20), ('late_fee', 1.25), ('yield_share', 3);
    insert into loans values
      ('CLOAN', 'active', 1000, 800), ('CLOAN', 'active', 500, 500), ('CLOAN', 'repaid', 300, 0),
      ('CLOAN', 'liquidated', 200, 0), ('COTRO', 'active', 9999, 9999);
  `);
  await db.exec(readFileSync(new URL("../supabase/migrations/0026_resumen_cartera.sql", import.meta.url), "utf8"));
}, 30_000);
afterAll(async () => {
  await db.close();
});

const resumen = async (contrato: string) =>
  (await db.query<{ r: { ingresos: Record<string, number>; cartera: Record<string, number> } }>(`select resumen_cartera($1) r`, [contrato])).rows[0].r;

it("suma los ingresos por tipo y la cartera del contrato", async () => {
  const r = await resumen("CLOAN");
  expect(r.ingresos).toEqual({ total: 39.25, interes: 15, originacion: 20, recargos: 1.25 });
  expect(r.cartera).toEqual({ activos: 2, pagados: 1, liquidados: 1, capitalPrestado: 2000, saldoPorCobrar: 1300 });
});

it("un contrato sin préstamos da ceros, no nulos", async () => {
  expect((await resumen("CNADA")).cartera).toEqual({ activos: 0, pagados: 0, liquidados: 0, capitalPrestado: 0, saldoPorCobrar: 0 });
});

it("solo el servidor la puede llamar", async () => {
  await db.exec("set role authenticated");
  try {
    await expect(resumen("CLOAN")).rejects.toThrow("permission denied");
  } finally {
    await db.exec("reset role");
  }
});
