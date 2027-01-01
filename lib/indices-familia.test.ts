// Con volumen (3.000 personas, 500 familias, un año de cobros y envíos), cada
// consulta de Familia usa su índice. Si alguien quita o cambia un índice, o
// reescribe una consulta de forma que deje de usarlo, esta prueba falla.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const migracion = (n: string) => readFileSync(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), "utf8");
const P = (expr: string) => `('00000000-0000-4000-8000-' || lpad((${expr})::text, 12, '0'))::uuid`;
const YO = "'00000000-0000-4000-8000-000000000007'";
let familia = "";

/** Los índices que aparecen en el plan de la consulta. */
async function indicesDe(sql: string): Promise<string[]> {
  const plan = (await db.query<{ "QUERY PLAN": string }>(`explain ${sql}`)).rows.map((r) => r["QUERY PLAN"]).join("\n");
  return [...plan.matchAll(/(?:Index|Index Only|Bitmap Index) Scan (?:Backward )?(?:using|on) (\w+)/g)].map((m) => m[1]);
}

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role; create schema auth;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create table profiles(id uuid primary key);
    insert into profiles select ${P("n")} from generate_series(1, 3000) n;
  `);
  for (const m of ["0009_pagos", "0012_cobros", "0014_envios_passkey", "0018_familia", "0038_limite_miembros", "0040_envios_por_fecha"]) await db.exec(migracion(m));
  await db.exec(`
    insert into families (id, name, created_by) select gen_random_uuid(), 'F' || n, ${P("n")} from generate_series(1, 500) n;
    insert into family_members (family_id, profile_id, role, status, joined_at)
      select id, ${P("rn")}, 'member', 'active', now() from (select f.id, row_number() over () as rn from families f, generate_series(1, 5) k) x;
    insert into payment_requests (code, collector_id, payer_id, amount_stroops, concept, expires_at, created_at)
      select substr(md5(n::text), 1, 10), ${P("1 + n % 2500")}, ${P("1 + (n + 1) % 2500")}, 100, 'x', now() + interval '7 days', now() - (n % 365) * interval '1 day'
        from generate_series(1, 30000) n;
    insert into transfers (sender_id, recipient_id, sender_address, recipient_address, amount_stroops, client_key, tx_hash, unsigned_xdr, expires_at, status, confirmed_at)
      select ${P("1 + n % 2500")}, ${P("1 + (n + 3) % 2500")}, 'G1', 'G2', 100, gen_random_uuid(), md5(n::text), 'x', now(), 'confirmed', now() - (n % 365) * interval '1 day'
        from generate_series(1, 30000) n;
    analyze;
  `);
  familia = (await db.query<{ id: string }>("select family_id as id from family_members limit 1")).rows[0].id;
}, 120_000);
afterAll(async () => {
  await db.close();
});

it("buscar la familia de alguien, sus miembros y sus invitaciones", async () => {
  expect(await indicesDe(`select family_id from family_members where profile_id = ${YO} and status = 'active'`)).toContain("family_members_una_familia");
  expect(await indicesDe(`select * from family_members where family_id = '${familia}' order by created_at`)).toContain("family_members_pkey");
  expect(await indicesDe(`select * from family_members where profile_id = ${YO} and status = 'invited' order by created_at desc`)).toContain(
    "family_members_invitaciones",
  );
});

it("los pedidos que me hicieron, los que hice y lo que pedí en el mes", async () => {
  expect(await indicesDe(`select * from payment_requests where payer_id = ${YO} order by created_at desc limit 30`)).toContain("payment_requests_pagador");
  expect(await indicesDe(`select * from payment_requests where collector_id = ${YO} and payer_id is not null order by created_at desc limit 30`)).toContain(
    "payment_requests_cobrador",
  );
  expect(
    await indicesDe(
      `select coalesce(sum(amount_stroops), 0) from payment_requests where collector_id = ${YO} and payer_id is not null and status in ('open', 'paid') and created_at >= now() - interval '30 days'`,
    ),
  ).toContain("payment_requests_cobrador");
});

it("el resumen del mes de una familia parte de sus 5 miembros, no de todos los envíos", async () => {
  const miembros = `select profile_id from family_members where family_id = '${familia}' and status = 'active'`;
  const envios = await indicesDe(
    `select count(*) from transfers t where t.status = 'confirmed' and t.confirmed_at >= now() - interval '30 days' and t.sender_id in (${miembros}) and t.recipient_id in (${miembros})`,
  );
  expect(envios.some((i) => i === "transfers_sender" || i === "transfers_recipient")).toBe(true);
  const pedidos = await indicesDe(
    `select count(*) from payment_requests where payer_id is not null and created_at >= now() - interval '30 days' and collector_id in (${miembros}) and payer_id in (${miembros})`,
  );
  expect(pedidos.some((i) => i === "payment_requests_cobrador" || i === "payment_requests_pagador")).toBe(true);
});

it("el uso del plan Familia en el mes lee solo los envíos de ese mes", async () => {
  const usados = await indicesDe(
    `select count(*) from transfers t where t.status = 'confirmed' and t.confirmed_at >= now() - interval '30 days' and t.confirmed_at < now()`,
  );
  expect(usados).toContain("transfers_confirmados_por_fecha");
});
