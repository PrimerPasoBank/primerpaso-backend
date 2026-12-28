// Reglas de la ruta antes de tocar el envío: cuenta congelada, uno mismo,
// datos mal formados y límite de intentos.
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const preparar = vi.fn();
vi.mock("@/lib/pagos/transferencias", () => ({ prepararEnvio: preparar }));
const limitar = vi.fn();
vi.mock("@/lib/seguridad/limite", () => ({ limitarAuth: limitar }));

const { POST } = await import("@/app/api/pagos/preparar/route");
const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA", congelada: false };
const CLAVE = "6f1c2d3e-0000-4000-8000-000000000001";
const pedir = (cuerpo: object) =>
  POST(new Request("http://x/api/pagos/preparar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }));

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue(ana);
  limitar.mockResolvedValue(null);
  preparar.mockResolvedValue({ id: "t1", estado: "pending" });
});

it("una cuenta congelada no puede enviar: 423 con su código, y no se prepara nada", async () => {
  sesion.mockResolvedValue({ ...ana, congelada: true });
  const res = await pedir({ handle: "luis", monto: "10", clave: CLAVE });
  expect(res.status).toBe(423);
  expect((await res.json()).codigo).toBe("CUENTA_CONGELADA");
  expect(preparar).not.toHaveBeenCalled();
  expect(limitar).not.toHaveBeenCalled();
});

it("pasa el monto exacto en stroops y la nota vacía como null", async () => {
  await pedir({ handle: "luis", monto: "20,50", nota: "", clave: CLAVE });
  expect(preparar).toHaveBeenCalledWith(ana, { handle: "luis", stroops: 205_000_000n, nota: null, clave: CLAVE });
});

it("datos mal formados se rechazan antes de preparar", async () => {
  for (const cuerpo of [{ handle: "luis", monto: "1.000,5", clave: CLAVE }, { handle: "luis", monto: "10", clave: "no-uuid" }, { monto: "10", clave: CLAVE }]) {
    expect((await pedir(cuerpo)).status).toBe(400);
  }
  expect(preparar).not.toHaveBeenCalled();
});

it("enviarse a uno mismo lo frena prepararEnvio con su mensaje", async () => {
  const { ErrorApi } = await import("@/lib/comun/api");
  preparar.mockRejectedValue(new ErrorApi("No puedes enviarte dinero a ti mismo"));
  const res = await pedir({ handle: "ana", monto: "10", clave: CLAVE });
  expect(res.status).toBe(400);
  expect((await res.json()).error).toBe("No puedes enviarte dinero a ti mismo");
});
