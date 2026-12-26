import { expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";

const cuotas = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/modulos/credito/adaptadores/repositorio", () => ({ cuotasSinPagar: cuotas }));

const { proximaCuotaDe } = await import("@/lib/modulos/credito/aplicacion/cuota");
const ana = { id: "ana" } as Usuario;
const AHORA = new Date("2026-12-10T12:00:00Z");

it("devuelve la próxima cuota de la persona", async () => {
  cuotas.mockResolvedValue([
    { loan_id: "l1", number: 2, due_at: "2026-12-15T12:00:00Z", principal_due: 50, interest_due: 1, paid_at: null, total: 6 },
  ]);
  expect(await proximaCuotaDe(ana, AHORA)).toMatchObject({ numero: 2, monto: 51, dias: 5, atrasada: false });
  expect(cuotas).toHaveBeenCalledWith("ana");
});

it("si la base falla, no tumba el Inicio", async () => {
  cuotas.mockRejectedValue(new Error("sin base"));
  expect(await proximaCuotaDe(ana, AHORA)).toBeNull();
});
