import { beforeEach, expect, it, vi } from "vitest";

const recordarCuotas = vi.fn(async () => ({ avisadas: 2 }));
vi.mock("@/lib/modulos/credito/aplicacion/recordatorios", () => ({ recordarCuotas }));

const { GET } = await import("@/app/api/cron/recordatorios/route");
const pedir = (authorization = "Bearer secreto") => GET(new Request("http://x/api/cron/recordatorios", { headers: { authorization } }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "secreto");
});

it("sin el secreto no avisa nada", async () => {
  expect((await pedir("Bearer otro")).status).toBe(401);
  expect(recordarCuotas).not.toHaveBeenCalled();
});

it("avisa las cuotas por vencer y dice cuántas", async () => {
  const res = await pedir();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, avisadas: 2 });
});

it("si la base falla responde 503 sin mostrar el error", async () => {
  recordarCuotas.mockRejectedValueOnce(new Error("caída con detalle interno"));
  const res = await pedir();
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ ok: false });
});
