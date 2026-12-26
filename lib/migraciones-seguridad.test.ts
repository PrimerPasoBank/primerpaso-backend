// Reglas que toda migración debe cumplir. Se leen los .sql, sin base: si
// alguien agrega una tabla o una función con privilegios y se olvida de
// cerrarla, falla aquí antes de llegar a Supabase.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const carpeta = new URL("../supabase/migrations/", import.meta.url);
const sql = readdirSync(carpeta)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(new URL(f, carpeta), "utf8"))
  .join("\n");

/** Funciones de las que dependen las políticas RLS: los clientes deben poder ejecutarlas. */
const USADAS_POR_RLS = new Set(["is_staff_platform", "my_role", "es_de_mi_familia"]);

const tablas = [...new Set([...sql.matchAll(/create table (?:if not exists )?(?:public\.)?"?(\w+)"?/gi)].map((m) => m[1]))];
const conRls = new Set([...sql.matchAll(/alter table (?:only )?(?:public\.)?"?(\w+)"? enable row level security/gi)].map((m) => m[1]));

/** Encabezado de cada función (lo que va entre el nombre y el cuerpo): ahí están security definer y search_path. */
const funciones = [...sql.matchAll(/create (?:or replace )?function (?:public\.)?(\w+)\s*\(([\s\S]*?)\bas\s+\$\w*\$/gi)].map((m) => ({
  nombre: m[1],
  encabezado: m[2],
}));
const definer = funciones.filter((f) => /security definer/i.test(f.encabezado));

describe("migraciones", () => {
  it("encuentra las tablas y funciones (la lectura de los .sql funciona)", () => {
    expect(tablas).toEqual(expect.arrayContaining(["profiles", "transfers", "eventos", "families"]));
    expect(definer.map((f) => f.nombre)).toEqual(expect.arrayContaining(["sesion_de", "handle_new_user", "buscar_clientes"]));
  });

  it("toda tabla tiene RLS activado", () => {
    expect(tablas.filter((t) => !conRls.has(t))).toEqual([]);
  });

  it("toda función security definer fija su search_path", () => {
    expect(definer.filter((f) => !/set search_path/i.test(f.encabezado)).map((f) => f.nombre)).toEqual([]);
  });

  it("toda función security definer quita la ejecución a PUBLIC, salvo las que usa la RLS", () => {
    const abiertas = [...new Set(definer.map((f) => f.nombre))].filter(
      (n) => !USADAS_POR_RLS.has(n) && !new RegExp(`revoke (?:all|execute) on function (?:public\\.)?${n}\\b[^;]*from[^;]*\\bpublic\\b`, "i").test(sql),
    );
    expect(abiertas).toEqual([]);
  });

  it("ninguna función con privilegios se le da a anon", () => {
    const paraAnon = definer.filter((f) => new RegExp(`grant execute on function (?:public\\.)?${f.nombre}\\b[^;]*\\banon\\b`, "i").test(sql));
    expect(paraAnon.map((f) => f.nombre)).toEqual([]);
  });
});
