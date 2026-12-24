import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const evento = (clave: string, tipo = "movimiento_recibido") =>
  db.exec(`insert into eventos (tipo, modulo, clave) values ('${tipo}', 'pagos', '${clave}')`);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table account_movements(id int); create table transfers(id int); create table notifications(id int);
    create publication supabase_realtime;
  `);
  await db.exec(readFileSync(new URL("../supabase/migrations/0011_lector.sql", import.meta.url), "utf8"));
}, 30_000);
afterAll(async () => { await db.close(); });

it("un mismo hecho entra una sola vez aunque el lector lo repita", async () => {
  await evento("mov:1");
  await expect(evento("mov:1")).rejects.toThrow("eventos_clave_key");
});

it("el tipo y el módulo son nombres simples", async () => {
  await expect(evento("mov:2", "Otro Tipo")).rejects.toThrow("eventos_tipo_check");
});

it("los movimientos, los envíos y los avisos salen por Realtime", async () => {
  const { rows } = await db.query<{ tablename: string }>(
    "select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1",
  );
  expect(rows.map((r) => r.tablename)).toEqual(["account_movements", "notifications", "transfers"]);
});

it("los clientes no leen ni escriben cursores ni eventos", async () => {
  await db.exec("set role authenticated");
  try {
    await expect(db.exec("select * from eventos")).rejects.toThrow("permission denied");
    await expect(db.exec("select * from chain_cursors")).rejects.toThrow("permission denied");
  } finally { await db.exec("reset role"); }
});

it("sin la publicación de Supabase (otra base) la migración igual corre", async () => {
  const otra = new PGlite();
  await otra.exec("create role anon; create role authenticated; create role service_role;");
  await otra.exec(readFileSync(new URL("../supabase/migrations/0011_lector.sql", import.meta.url), "utf8"));
  await otra.close();
});
