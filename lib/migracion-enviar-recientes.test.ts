import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const migracion = readFileSync(new URL("../supabase/migrations/0028_enviar_recientes.sql", import.meta.url), "utf8");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ana, luis, carla, mama, opera, ana2] = [1, 2, 3, 4, 5, 6].map(id);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create type user_role as enum ('student', 'guarantor', 'operator', 'admin', 'personal');
    create table profiles (id uuid primary key, full_name text, handle text unique, role user_role not null default 'personal');
    create table transfers (
      id serial primary key, sender_id uuid not null, recipient_id uuid not null,
      status text not null default 'pending', created_at timestamptz not null
    );
    insert into profiles values
      ('${ana}', 'Ana Rojas', 'ana', 'personal'),
      ('${luis}', 'Luis Pérez', 'luis_p', 'student'),
      ('${carla}', 'Carla Mendoza', 'carla', 'personal'),
      ('${mama}', 'Mamá', 'mama', 'guarantor'),
      ('${opera}', 'Operadora', 'ana_equipo', 'operator'),
      ('${ana2}', 'Ana Quispe', 'anaq', 'personal');
    insert into transfers (sender_id, recipient_id, status, created_at) values
      ('${ana}', '${luis}', 'confirmed', '2026-12-01'),
      ('${ana}', '${carla}', 'confirmed', '2026-12-10'),
      ('${ana}', '${luis}', 'confirmed', '2026-12-20'),
      ('${ana}', '${mama}', 'failed', '2026-12-25'),
      ('${ana}', '${opera}', 'confirmed', '2026-12-26'),
      ('${luis}', '${carla}', 'confirmed', '2026-12-27');
  `);
  await db.exec(migracion);
}, 30_000);
afterAll(async () => {
  await db.close();
});

describe("destinatarios_recientes", () => {
  const recientes = async (quien: string, limite?: number) =>
    (await db.query<{ handle: string }>("select handle from destinatarios_recientes($1, $2)", [quien, limite ?? 8])).rows.map((r) => r.handle);

  it("una vez por persona, la más reciente primero, solo envíos confirmados y sin el equipo", async () => {
    expect(await recientes(ana)).toEqual(["luis_p", "carla"]);
  });

  it("cada quien ve solo a quienes les envió y respeta el límite", async () => {
    expect(await recientes(luis)).toEqual(["carla"]);
    expect(await recientes(carla)).toEqual([]);
    expect(await recientes(ana, 1)).toEqual(["luis_p"]);
  });
});

describe("sugerir_usuarios", () => {
  const sugerir = async (prefijo: string | null, excluir: string | null = null) =>
    (await db.query<{ handle: string }>("select handle from sugerir_usuarios($1, $2, 5)", [prefijo, excluir])).rows.map((r) => r.handle);

  it("busca por el comienzo del @usuario, en orden, sin el equipo ni la propia cuenta", async () => {
    expect(await sugerir("an")).toEqual(["ana", "anaq"]);
    expect(await sugerir("an", ana)).toEqual(["anaq"]);
    expect(await sugerir("ca")).toEqual(["carla"]);
  });

  it("el guion bajo es literal, no un comodín", async () => {
    expect(await sugerir("luis_")).toEqual(["luis_p"]);
    expect(await sugerir("an_")).toEqual([]);
  });

  it("no busca con menos de 2 letras ni con caracteres fuera de un @usuario", async () => {
    expect(await sugerir("a")).toEqual([]);
    expect(await sugerir(null)).toEqual([]);
    expect(await sugerir("a%")).toEqual([]);
    expect(await sugerir("an'; drop table profiles; --")).toEqual([]);
  });
});

it("se puede volver a correr sin error", async () => {
  await db.exec(migracion);
});
