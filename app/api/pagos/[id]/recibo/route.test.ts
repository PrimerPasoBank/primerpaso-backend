import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const porId = vi.fn();
vi.mock("@/lib/pagos/repositorio", () => ({
  envioPorId: porId,
  perfilDe: async (id: string) => ({ nombre: id === "ana" ? "Ana Rojas" : "Luis Pérez", handle: id }),
}));

const { GET } = await import("@/app/api/pagos/[id]/recibo/route");
const ID = "1a2b3c4d-0000-4000-8000-000000000001";
const pedir = (id = ID) => GET(new Request(`http://x/api/pagos/${id}/recibo`), { params: Promise.resolve({ id }) });
const quien = (id: string) => ({ id, email: `${id}@example.test`, handle: id, esStaff: false, wallet: "C" });
const ENVIO = {
  id: ID,
  sender_id: "ana",
  recipient_id: "luis",
  amount_stroops: 255_000_000,
  fee_stroops: 0,
  note: "Almuerzo",
  status: "confirmed",
  created_at: "2026-12-28T12:00:00Z",
  confirmed_at: "2026-12-28T12:00:06Z",
  tx_hash: "abc",
};

beforeEach(() => {
  vi.clearAllMocks();
  porId.mockResolvedValue(ENVIO);
});

it("quien envió ve el recibo completo con el enlace al comprobante", async () => {
  sesion.mockResolvedValue(quien("ana"));
  const res = await pedir();
  expect(res.status).toBe(200);
  const { recibo } = await res.json();
  expect(recibo).toMatchObject({ codigo: "PP-1A2B3C4D", rol: "enviado", stroops: "255000000", de: { handle: "ana" }, para: { nombre: "Luis Pérez" } });
  expect(recibo.link).toMatch(/\/tx\/abc$/);
});

it("quien recibió lo ve solo si se confirmó", async () => {
  sesion.mockResolvedValue(quien("luis"));
  expect((await (await pedir()).json()).recibo.rol).toBe("recibido");
  porId.mockResolvedValue({ ...ENVIO, status: "pending", confirmed_at: null });
  expect((await pedir()).status).toBe(404);
});

it("un tercero, un id que no existe o mal escrito responden igual: 404", async () => {
  sesion.mockResolvedValue(quien("carla"));
  const ajeno = await pedir();
  expect(ajeno.status).toBe(404);
  porId.mockResolvedValue(null);
  const noExiste = await pedir();
  expect(await noExiste.json()).toEqual(await ajeno.json());
  expect((await pedir("no-es-uuid")).status).toBe(404);
});
