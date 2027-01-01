import { beforeEach, describe, expect, it, vi } from "vitest";

type Cuota = { id: string; loan_id: string; number: number; due_at: string; principal_due: number; interest_due: number; student_id: string; total: number; onchain_loan_id: number };
const m = { cuotas: [] as Cuota[], marcadas: null as string[] | null, ventana: null as null | { desde: string; hasta: string } };
const notificar = vi.fn(async () => {});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/comun/api", () => ({ notificar }));
vi.mock("@/lib/modulos/credito/adaptadores/repositorio", () => ({
  cuotasPorRecordar: async (desde: Date, hasta: Date) => {
    m.ventana = { desde: desde.toISOString(), hasta: hasta.toISOString() };
    return m.cuotas;
  },
  marcarRecordadas: async (ids: string[]) => m.marcadas ?? ids,
}));

const { recordarCuotas } = await import("@/lib/modulos/credito/aplicacion/recordatorios");
const AHORA = new Date("2027-01-01T12:00:00Z");
const cuota = (id: string, extra: Partial<Cuota> = {}): Cuota => ({
  id,
  loan_id: "l1",
  number: 3,
  due_at: "2027-01-03T12:00:00Z",
  principal_due: 100,
  interest_due: 6.67,
  student_id: "ana",
  total: 12,
  onchain_loan_id: 7,
  ...extra,
});

beforeEach(() => {
  m.cuotas = [];
  m.marcadas = null;
  notificar.mockClear();
});

describe("recordatorio de cuota", () => {
  it("busca las cuotas que vencen en los próximos 3 días", async () => {
    await recordarCuotas(AHORA);
    expect(m.ventana).toEqual({ desde: "2027-01-01T12:00:00.000Z", hasta: "2027-01-04T12:00:00.000Z" });
  });

  it("avisa a quien debe cada cuota, con el monto, el número y la fecha", async () => {
    m.cuotas = [cuota("c1")];
    expect(await recordarCuotas(AHORA)).toEqual({ avisadas: 1 });
    expect(notificar).toHaveBeenCalledWith("ana", "installment_due_soon", { prestamo: 7, numero: 3, total: 12, monto: 106.67, vence: "2027-01-03T12:00:00Z" });
  });

  it("solo avisa las que logró marcar: si otro cron ya las marcó, no repite el aviso", async () => {
    m.cuotas = [cuota("c1"), cuota("c2", { student_id: "luis" })];
    m.marcadas = ["c2"];
    expect(await recordarCuotas(AHORA)).toEqual({ avisadas: 1 });
    expect(notificar).toHaveBeenCalledTimes(1);
    expect(notificar).toHaveBeenCalledWith("luis", "installment_due_soon", expect.anything());
  });

  it("sin cuotas por vencer no marca ni avisa", async () => {
    expect(await recordarCuotas(AHORA)).toEqual({ avisadas: 0 });
    expect(notificar).not.toHaveBeenCalled();
  });
});
