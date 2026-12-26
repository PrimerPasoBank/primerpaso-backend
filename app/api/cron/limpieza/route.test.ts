import { beforeEach, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ rpc }) }));

const { GET } = await import("@/app/api/cron/limpieza/route");
const pedir = (authorization = "Bearer secreto") => GET(new Request("http://x/api/cron/limpieza", { headers: { authorization } }));
const lote = (avisos: number, eventos = 0) => ({ data: { desafios: 0, preparadas: 0, intentos: 0, avisos, eventos }, error: null });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "secreto");
});

it("sin el secreto no limpia nada", async () => {
  expect((await pedir("Bearer otro")).status).toBe(401);
  expect(rpc).not.toHaveBeenCalled();
});

it("repite mientras una tabla llena el lote y suma lo borrado", async () => {
  rpc.mockResolvedValueOnce(lote(5000, 3)).mockResolvedValueOnce(lote(5000)).mockResolvedValueOnce(lote(12));
  const res = await pedir();
  expect(res.status).toBe(200);
  expect((await res.json()).borrados).toMatchObject({ avisos: 10012, eventos: 3 });
  expect(rpc).toHaveBeenCalledTimes(3);
  expect(rpc).toHaveBeenCalledWith("limpiar_datos_viejos", { p_lote: 5000 });
});

it("no pasa de 10 vueltas aunque siga habiendo", async () => {
  rpc.mockResolvedValue(lote(5000));
  await pedir();
  expect(rpc).toHaveBeenCalledTimes(10);
});

it("si la base falla responde 503 con lo que alcanzó a borrar", async () => {
  rpc.mockResolvedValueOnce(lote(5000)).mockResolvedValueOnce({ data: null, error: { message: "caída" } });
  const res = await pedir();
  expect(res.status).toBe(503);
  expect((await res.json()).borrados.avisos).toBe(5000);
});
