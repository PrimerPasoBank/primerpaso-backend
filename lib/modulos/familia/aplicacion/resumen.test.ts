import { beforeEach, expect, it, vi } from "vitest";
import type { Usuario } from "@/lib/seguridad/auth";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/comun/api", () => ({
  ErrorApi: class extends Error {
    constructor(msg: string, public status = 400) {
      super(msg);
    }
  },
}));
const familiaDe = vi.fn();
const resumenDelMes = vi.fn();
vi.mock("@/lib/modulos/familia/adaptadores/repositorio", () => ({ familiaDe, resumenDelMes }));

const { resumenDeFamilia } = await import("@/lib/modulos/familia/aplicacion/resumen");
const ana = { id: "ana" } as Usuario;

beforeEach(() => vi.clearAllMocks());

it("resume el mes de la familia en hora de La Paz, con el monto como texto", async () => {
  familiaDe.mockResolvedValue({ id: "f1", nombre: "Rojas", creada: "" });
  resumenDelMes.mockResolvedValue({ envios: 3, movido: 16_000_000, pedidos: 3, pagados: 1, rechazados: 1 });
  expect(await resumenDeFamilia(ana, "2026-12")).toEqual({ mes: "2026-12", envios: 3, movido: "16000000", pedidos: 3, pagados: 1, rechazados: 1 });
  expect(resumenDelMes).toHaveBeenCalledWith("f1", "2026-12-01T00:00:00-04:00", "2027-01-01T00:00:00-04:00");
});

it("sin familia, un 404 que lo explica", async () => {
  familiaDe.mockResolvedValue(null);
  await expect(resumenDeFamilia(ana, "2026-12")).rejects.toMatchObject({ message: "Todavía no estás en una familia", status: 404 });
  expect(resumenDelMes).not.toHaveBeenCalled();
});
