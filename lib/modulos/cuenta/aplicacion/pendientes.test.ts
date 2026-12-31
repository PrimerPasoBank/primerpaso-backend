import { describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";

vi.mock("server-only", () => ({}));
const porPagar = vi.fn();
vi.mock("@/lib/modulos/familia/aplicacion/pedidos", () => ({ pedidosPorPagar: porPagar }));
const invitaciones = vi.fn(async () => [] as unknown[]);
vi.mock("@/lib/modulos/familia/aplicacion/familia", () => ({ invitacionesParaMi: invitaciones }));
const { pendientesDe } = await import("./pendientes");

const CUENTA_PASSKEY = "CA3D5KRYM6CB7OWQ6TWYRR3Z4T7GNZLKERYNZGGA5SOAOPIFY6YQGAXE";
const CUENTA_ANTERIOR = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
const u = (extra: Partial<Usuario>) => ({ id: "ana", handle: "ana", kycStatus: null, wallet: CUENTA_PASSKEY, ...extra }) as Usuario;

describe("pendientesDe", () => {
  it("junta los pedidos por pagar con el estado de la identidad", async () => {
    porPagar.mockResolvedValue([{ codigo: "x" }]);
    expect(await pendientesDe(u({ kycStatus: "rejected" }))).toEqual({ pedidos: [{ codigo: "x" }], invitaciones: [], identidad: "rechazada", sinPasskey: false });
    expect((await pendientesDe(u({ kycStatus: "pending" }))).identidad).toBe("en_revision");
    expect((await pendientesDe(u({ kycStatus: "approved" }))).identidad).toBeNull();
  });

  it("marca la cuenta anterior sin passkey", async () => {
    porPagar.mockResolvedValue([]);
    expect((await pendientesDe(u({ wallet: CUENTA_ANTERIOR }))).sinPasskey).toBe(true);
    expect((await pendientesDe(u({ wallet: null }))).sinPasskey).toBe(false);
  });

  it("si los pedidos fallan, el resto igual llega", async () => {
    porPagar.mockRejectedValue(new Error("base"));
    expect((await pendientesDe(u({}))).pedidos).toEqual([]);
  });

  it("trae las invitaciones a una familia para responderlas desde el Inicio", async () => {
    porPagar.mockResolvedValue([]);
    const inv = { familiaId: "f1", nombre: "Familia Rojas", invitadoPor: { nombre: "Ana Rojas", handle: "ana" }, creada: "2026-12-30T00:00:00Z" };
    invitaciones.mockResolvedValueOnce([inv]);
    expect((await pendientesDe(u({}))).invitaciones).toEqual([inv]);
  });

  it("si las invitaciones fallan, el resto igual llega", async () => {
    porPagar.mockResolvedValue([{ codigo: "x" }]);
    invitaciones.mockRejectedValueOnce(new Error("base"));
    expect(await pendientesDe(u({}))).toMatchObject({ pedidos: [{ codigo: "x" }], invitaciones: [] });
  });
});
