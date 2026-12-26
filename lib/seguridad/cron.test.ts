import { describe, expect, it } from "vitest";
import { cronAutorizado } from "./cron";

const pedido = (authorization?: string) =>
  new Request("http://x/api/cron", { headers: authorization ? { authorization } : {} });

describe("cronAutorizado", () => {
  it("acepta solo el secreto exacto con Bearer", () => {
    expect(cronAutorizado(pedido("Bearer s3creto-largo"), "s3creto-largo")).toBe(true);
    expect(cronAutorizado(pedido("Bearer s3creto-larg"), "s3creto-largo")).toBe(false);
    expect(cronAutorizado(pedido("s3creto-largo"), "s3creto-largo")).toBe(false);
    expect(cronAutorizado(pedido("bearer s3creto-largo"), "s3creto-largo")).toBe(false);
  });

  it("sin header o sin secreto configurado no deja pasar", () => {
    expect(cronAutorizado(pedido(), "s3creto")).toBe(false);
    expect(cronAutorizado(pedido("Bearer "), "")).toBe(false);
    expect(cronAutorizado(pedido("Bearer undefined"), undefined)).toBe(false);
  });
});
