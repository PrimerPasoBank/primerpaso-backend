import { describe, expect, it } from "vitest";
import {
  cobroSchema,
  familiaSchema,
  invitarFamiliaSchema,
  loginSchema,
  pagoCobroSchema,
  pagoSchema,
  parametrosSchema,
  pedidoSchema,
  registroSchema,
  solicitudSchema,
  verificarCodigoSchema,
} from "@/lib/seguridad/validation";

describe("validación de entradas", () => {
  it("normaliza el email (espacios y mayúsculas)", () => {
    const r = loginSchema.parse({ email: "  Ana@PrimerPaso.TEST ", password: "x" });
    expect(r.email).toBe("ana@primerpaso.test");
  });

  it("exige contraseña de al menos 8 caracteres al registrarse", () => {
    expect(registroSchema.safeParse({ fullName: "Ana Rojas", email: "a@b.co", password: "corta" }).success).toBe(false);
    expect(registroSchema.safeParse({ fullName: "Ana Rojas", email: "a@b.co", password: "suficiente" }).success).toBe(true);
  });

  it("rechaza el dominio reservado de los emails internos (no se puede pre-registrar la cuenta de una wallet ajena)", () => {
    expect(
      registroSchema.safeParse({
        fullName: "Atacante",
        email: "wallet-abc123@wallet.primerpaso.local",
        password: "suficiente",
      }).success,
    ).toBe(false);
  });

  it("el código de ingreso tiene 6 a 8 dígitos", () => {
    expect(verificarCodigoSchema.safeParse({ email: "a@b.co", code: "12345" }).success).toBe(false);
    expect(verificarCodigoSchema.safeParse({ email: "a@b.co", code: "123456" }).success).toBe(true);
    expect(verificarCodigoSchema.safeParse({ email: "a@b.co", code: "12a456" }).success).toBe(false);
  });

  it("la solicitud solo acepta propósitos conocidos y monto positivo", () => {
    const base = { amountUsd: "1000", installments: "10", purpose: "tuition" };
    expect(solicitudSchema.parse(base)).toMatchObject({ amountUsd: 1000, installments: 10 });
    expect(solicitudSchema.safeParse({ ...base, purpose: "viaje" }).success).toBe(false);
    expect(solicitudSchema.safeParse({ ...base, amountUsd: "-5" }).success).toBe(false);
  });

  it("el garante de la familia es opcional y llega como id", () => {
    const base = { amountUsd: "1000", installments: "10", purpose: "tuition" };
    expect(solicitudSchema.parse(base).garanteId).toBeUndefined();
    const id = "8f9a2c34-1b6d-4e2a-9c3f-0a1b2c3d4e5f";
    expect(solicitudSchema.parse({ ...base, garanteId: id }).garanteId).toBe(id);
    expect(solicitudSchema.safeParse({ ...base, garanteId: "carlos" }).success).toBe(false);
  });

  it("el pago exige un id de préstamo positivo", () => {
    expect(pagoSchema.safeParse({ loanId: 0 }).success).toBe(false);
    expect(pagoSchema.parse({ loanId: "4" }).loanId).toBe(4);
  });

  it("los montos propios del pago (pago adelantado) tienen tope y no aceptan negativos", () => {
    expect(pagoSchema.safeParse({ loanId: 4, principalUsd: 900, interestUsd: 6.0000001 }).success).toBe(true);
    expect(pagoSchema.safeParse({ loanId: 4, principalUsd: -1 }).success).toBe(false);
    expect(pagoSchema.safeParse({ loanId: 4, principalUsd: 100_001 }).success).toBe(false);
    expect(pagoSchema.safeParse({ loanId: 4, interestUsd: 1e20 }).success).toBe(false);
  });

  it("los parámetros del admin respetan los rangos en bps", () => {
    const ok = {
      max_ltv_bps: "8000",
      rate_bps: 800,
      origination_fee_bps: 100,
      late_fee_bps: 200,
      yield_share_platform_bps: 2500,
      grace_seconds: 120,
      min_amount_usd: 100,
      max_amount_usd: 3000,
      max_installments: 12,
    };
    expect(parametrosSchema.parse(ok).max_ltv_bps).toBe(8000);
    expect(parametrosSchema.safeParse({ ...ok, max_ltv_bps: 10_001 }).success).toBe(false);
    expect(parametrosSchema.safeParse({ ...ok, origination_fee_bps: 10_000 }).success).toBe(false);
  });
});

describe("cobros", () => {
  it("el monto es opcional: vacío o ausente lo elige quien paga", () => {
    expect(cobroSchema.parse({ concepto: "Vaquita" }).monto).toBeNull();
    expect(cobroSchema.parse({ concepto: "Vaquita", monto: "  " }).monto).toBeNull();
    expect(cobroSchema.parse({ concepto: "Almuerzo", monto: "25.5" }).monto).toBe(255_000_000n);
  });

  it("rechaza un monto inválido, un concepto vacío o largo y días fuera de rango", () => {
    expect(cobroSchema.safeParse({ concepto: "x", monto: "-1" }).success).toBe(false);
    expect(cobroSchema.safeParse({ concepto: "   " }).success).toBe(false);
    expect(cobroSchema.safeParse({ concepto: "x".repeat(141) }).success).toBe(false);
    expect(cobroSchema.safeParse({ concepto: "x", dias: 31 }).success).toBe(false);
    expect(cobroSchema.parse({ concepto: " Cuota ", dias: "3" })).toEqual({ concepto: "Cuota", dias: 3, monto: null });
  });

  it("pagar un cobro exige la clave del pago", () => {
    expect(pagoCobroSchema.safeParse({}).success).toBe(false);
    expect(pagoCobroSchema.parse({ clave: "8f9a2c34-1b6d-4e2a-9c3f-0a1b2c3d4e5f" }).monto).toBeNull();
  });

  it("familia: nombre de hasta 40 y @usuario con o sin arroba", () => {
    expect(familiaSchema.parse({ nombre: "  Rojas " }).nombre).toBe("Rojas");
    expect(familiaSchema.safeParse({ nombre: "x".repeat(41) }).success).toBe(false);
    expect(invitarFamiliaSchema.parse({ handle: "@Carlos" }).handle).toBe("carlos");
    expect(invitarFamiliaSchema.safeParse({ handle: "a b" }).success).toBe(false);
  });

  it("pedir dinero exige monto y concepto", () => {
    expect(pedidoSchema.parse({ handle: "ana", monto: "50", concepto: " Pasaje " })).toEqual({
      handle: "ana",
      monto: 500_000_000n,
      concepto: "Pasaje",
    });
    expect(pedidoSchema.safeParse({ handle: "ana", concepto: "Pasaje" }).success).toBe(false);
    expect(pedidoSchema.safeParse({ handle: "ana", monto: "0", concepto: "Pasaje" }).success).toBe(false);
    expect(pedidoSchema.safeParse({ handle: "ana", monto: "5", concepto: "" }).success).toBe(false);
  });
});
