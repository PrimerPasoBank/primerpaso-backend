import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/comun/api", () => ({ ErrorApi: class extends Error {}, linkTx: (h: string) => `https://explorador/tx/${h}` }));
const { armarDetalle } = await import("@/lib/pagos/detalle-movimiento");

const fila = (extra = {}) => ({
  event_id: "0000000000000000001-0000000001",
  direction: "in",
  counterparty: "GABCDEFGHIJKLMNOPQRSTUVWXYZ",
  amount_stroops: 105_000_000,
  tx_hash: "ab12cd34ef56",
  occurred_at: "2026-12-28T15:00:00Z",
  envio_id: null,
  envio_nombre: null,
  envio_handle: null,
  envio_nota: null,
  hay_envio: false,
  es_apertura: false,
  es_cuota: false,
  garantia_tipo: null,
  ...extra,
});

it("un envío usa el código de su recibo y muestra a la persona con su @usuario", () => {
  const d = armarDetalle(fila({ direction: "out", hay_envio: true, envio_id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", envio_nombre: "Carlos Mamani", envio_handle: "carlos", envio_nota: "pasaje" }));
  expect(d).toMatchObject({
    tipo: "envio_enviado",
    titulo: "Carlos Mamani",
    nota: "pasaje",
    stroops: "-105000000",
    codigo: "PP-AAAAAAAA",
    contraparte: { nombre: "Carlos Mamani", handle: "carlos" },
    envioId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    link: "https://explorador/tx/ab12cd34ef56",
  });
});

it("lo que llega de afuera usa el código de la transacción y la cuenta acortada", () => {
  expect(armarDetalle(fila())).toMatchObject({ tipo: "externo_recibido", codigo: "PP-AB12CD34", contraparte: { cuenta: "GABCDE…UVWXYZ" }, envioId: null, hash: "ab12cd34ef56" });
});

it("el dinero de prueba no tiene contraparte", () => {
  expect(armarDetalle(fila({ counterparty: null }))).toMatchObject({ tipo: "dinero_de_prueba", contraparte: null });
});
