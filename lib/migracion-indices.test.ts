import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const migracion = readFileSync(new URL("../supabase/migrations/0022_indices.sql", import.meta.url), "utf8");

const indices = async () =>
  (await db.query<{ indexname: string }>(`select indexname from pg_indexes where schemaname = 'public'`)).rows.map((r) => r.indexname);

beforeAll(async () => {
  await db.exec(`
    create table loans (id int primary key, loan_contract_id text, onchain_loan_id int,
                        constraint loans_loan_contract_id_onchain_loan_id_key unique (loan_contract_id, onchain_loan_id));
    create unique index loans_onchain_unico on loans (loan_contract_id, onchain_loan_id);
    create table installments (loan_id int, number int, constraint installments_loan_id_number_key unique (loan_id, number));
    create unique index installments_cuota_unica on installments (loan_id, number);
    -- payments sin la restricción: su índice único es la única garantía y debe quedarse.
    create table payments (tx_hash text);
    create unique index payments_tx_unico on payments (tx_hash);
    create table collateral_events (tx_hash text, type text, constraint collateral_events_tx_hash_type_key unique (tx_hash, type));
    create unique index collateral_events_tx_tipo_unico on collateral_events (tx_hash, type);
    create table notifications (profile_id uuid, read_at timestamptz, created_at timestamptz);
    create index idx_notifications_profile on notifications (profile_id, read_at);
    create table audit_logs (actor_id uuid, entity text, entity_id text, created_at timestamptz);
    create table guarantor_invitations (student_id uuid, guarantor_id uuid, created_at timestamptz);
    create table loan_applications (student_id uuid, guarantor_id uuid, status text, created_at timestamptz);
    create table transfers (status text, expires_at timestamptz);
    create table payment_requests (collector_id uuid, status text, expires_at timestamptz);
  `);
  await db.exec(migracion);
}, 30_000);
afterAll(async () => {
  await db.close();
});

it("quita los índices repetidos solo donde la restricción equivalente existe", async () => {
  const hay = await indices();
  expect(hay).not.toContain("loans_onchain_unico");
  expect(hay).not.toContain("installments_cuota_unica");
  expect(hay).not.toContain("collateral_events_tx_tipo_unico");
  expect(hay).toContain("payments_tx_unico");
  expect(hay).toContain("loans_loan_contract_id_onchain_loan_id_key");
});

it("crea los índices de avisos, auditoría, crédito y pendientes", async () => {
  const hay = await indices();
  for (const nombre of [
    "notifications_recientes", "notifications_sin_leer", "audit_logs_recientes", "audit_logs_entidad", "audit_logs_actor",
    "guarantor_invitations_estudiante", "guarantor_invitations_garante", "loan_applications_estudiante",
    "loan_applications_garante", "loan_applications_por_estado", "transfers_pendientes", "payment_requests_abiertos",
  ]) expect(hay).toContain(nombre);
  expect(hay).not.toContain("idx_notifications_profile");
});

it("se puede volver a correr sin fallar", async () => {
  await expect(db.exec(migracion)).resolves.toBeDefined();
});
