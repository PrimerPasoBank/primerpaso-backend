import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
vi.mock("@/lib/seguridad/limite", () => ({ limitarAuth: async () => null }));
const VACIA = { familia: null, invitaciones: [] };
const familia = {
  verFamilia: vi.fn(async () => VACIA),
  crearFamilia: vi.fn(async () => VACIA),
  invitarAFamilia: vi.fn(async () => VACIA),
  aceptarInvitacion: vi.fn(async () => VACIA),
  rechazarInvitacion: vi.fn(async () => VACIA),
  salirDeFamilia: vi.fn(async () => VACIA),
  quitarDeFamilia: vi.fn(async () => VACIA),
  pasarAdministracion: vi.fn(async () => VACIA),
  ponerLimite: vi.fn(async () => VACIA),
};
const pedidos = {
  pedirDinero: vi.fn(async () => ({ codigo: "Abcdefghij" })),
  misPedidos: vi.fn(async () => ({ recibidos: [], enviados: [] })),
  rechazarPedido: vi.fn(async () => {}),
};
vi.mock("@/lib/modulos/familia/aplicacion/familia", () => familia);
vi.mock("@/lib/modulos/familia/aplicacion/pedidos", () => pedidos);
const resumenDeFamilia = vi.fn(async (_u: unknown, mes: string) => ({ mes, envios: 2, movido: "15000000", pedidos: 1, pagados: 1, rechazados: 0 }));
vi.mock("@/lib/modulos/familia/aplicacion/resumen", () => ({ resumenDeFamilia }));
const garantesPosibles = vi.fn(async () => [{ id: "c", nombre: "Carlos", handle: "carlos", puede: true, motivo: null }]);
vi.mock("@/lib/modulos/credito/aplicacion/garante", () => ({ garantesPosibles }));

const raiz = await import("@/app/api/familia/route");
const invitar = await import("@/app/api/familia/invitaciones/route");
const aceptar = await import("@/app/api/familia/invitaciones/[familiaId]/aceptar/route");
const quitar = await import("@/app/api/familia/miembros/[perfilId]/route");
const salir = await import("@/app/api/familia/salir/route");
const administracion = await import("@/app/api/familia/administracion/route");
const resumen = await import("@/app/api/familia/resumen/route");
const pedir = await import("@/app/api/familia/pedidos/route");
const rechazar = await import("@/app/api/familia/pedidos/[codigo]/rechazar/route");
const garantes = await import("@/app/api/familia/garantes/route");

const ana = { id: "ana", email: "ana@example.test", handle: "ana", esStaff: false, wallet: "CANA" };
const post = (body: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(body) });
const ID = "8f9a2c34-1b6d-4e2a-9c3f-0a1b2c3d4e5f";

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue(ana);
});

describe("/api/familia", () => {
  it("sin sesión no se ve ni se crea", async () => {
    sesion.mockResolvedValue(null);
    expect((await raiz.GET()).status).toBe(401);
    expect((await raiz.POST(post({ nombre: "Rojas" }))).status).toBe(401);
    expect((await salir.POST()).status).toBe(401);
  });

  it("crea con el nombre limpio y explica uno vacío", async () => {
    expect((await raiz.POST(post({ nombre: " Rojas " }))).status).toBe(201);
    expect(familia.crearFamilia).toHaveBeenCalledWith(ana, "Rojas");
    const malo = await raiz.POST(post({ nombre: "" }));
    expect(malo.status).toBe(400);
    expect((await malo.json()).error).toBe("Ponle un nombre a tu familia");
  });

  it("invita por @usuario; una cuenta congelada no invita ni pide dinero", async () => {
    expect((await invitar.POST(post({ handle: "@carlos" }))).status).toBe(201);
    expect(familia.invitarAFamilia).toHaveBeenCalledWith(ana, "carlos");
    sesion.mockResolvedValue({ ...ana, congelada: true });
    expect((await invitar.POST(post({ handle: "carlos" }))).status).toBe(423);
    expect((await pedir.POST(post({ handle: "carlos", monto: "5", concepto: "Pasaje" }))).status).toBe(423);
    expect((await raiz.GET()).status).toBe(200);
  });

  it("un id que no es uuid responde 404 sin llegar a la aplicación", async () => {
    const params = (familiaId: string) => ({ params: Promise.resolve({ familiaId }) });
    expect((await aceptar.POST(post({}), params("no-es-id"))).status).toBe(404);
    expect(familia.aceptarInvitacion).not.toHaveBeenCalled();
    expect((await aceptar.POST(post({}), params(ID.toUpperCase()))).status).toBe(200);
    expect(familia.aceptarInvitacion).toHaveBeenCalledWith(ana, ID);
    const res = await quitar.DELETE(new Request("http://x", { method: "DELETE" }), { params: Promise.resolve({ perfilId: ID }) });
    expect(res.status).toBe(200);
    expect(familia.quitarDeFamilia).toHaveBeenCalledWith(ana, ID);
  });
});

describe("límite mensual de un miembro", () => {
  const put = (body: unknown) => new Request("http://x", { method: "PUT", body: JSON.stringify(body) });
  const enId = { params: Promise.resolve({ perfilId: ID }) };

  it("el dueño pone un monto en dólares, o null para quitarlo", async () => {
    expect((await quitar.PUT(put({ limite: "50" }), enId)).status).toBe(200);
    expect(familia.ponerLimite).toHaveBeenLastCalledWith(ana, ID, 500_000_000n);
    expect((await quitar.PUT(put({ limite: null }), enId)).status).toBe(200);
    expect(familia.ponerLimite).toHaveBeenLastCalledWith(ana, ID, null);
  });

  it("un monto que no sirve se explica y no llega a la base", async () => {
    for (const limite of ["0", "abc", "-5", undefined]) {
      const res = await quitar.PUT(put({ limite }), enId);
      expect(res.status, String(limite)).toBe(400);
    }
    expect(familia.ponerLimite).not.toHaveBeenCalled();
  });
});

describe("/api/familia/resumen", () => {
  it("da el resumen del mes pedido, sin guardarlo en caché", async () => {
    const res = await resumen.GET(new Request("http://x/api/familia/resumen?mes=2026-11"));
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect((await res.json()).resumen).toMatchObject({ mes: "2026-11", envios: 2 });
    expect(resumenDeFamilia).toHaveBeenCalledWith(ana, "2026-11");
  });

  it("un mes mal escrito se explica; sin sesión no se ve", async () => {
    expect((await resumen.GET(new Request("http://x/api/familia/resumen?mes=dic"))).status).toBe(400);
    sesion.mockResolvedValue(null);
    expect((await resumen.GET(new Request("http://x/api/familia/resumen"))).status).toBe(401);
    expect(resumenDeFamilia).not.toHaveBeenCalled();
  });
});

describe("/api/familia/administracion", () => {
  it("pasa la administración a un id válido; uno inventado no llega a la base", async () => {
    expect((await administracion.POST(post({ perfilId: ID.toUpperCase() }))).status).toBe(200);
    expect(familia.pasarAdministracion).toHaveBeenCalledWith(ana, ID);
    for (const perfilId of ["ana", "", undefined]) {
      expect((await administracion.POST(post({ perfilId }))).status).toBe(404);
    }
    expect(familia.pasarAdministracion).toHaveBeenCalledTimes(1);
  });

  it("sin sesión no se puede", async () => {
    sesion.mockResolvedValue(null);
    expect((await administracion.POST(post({ perfilId: ID }))).status).toBe(401);
  });
});

describe("/api/familia/pedidos", () => {
  it("pide dinero con el monto en stroops", async () => {
    const res = await pedir.POST(post({ handle: "carlos", monto: "12.5", concepto: "Libros", dias: 3 }));
    expect(res.status).toBe(201);
    expect(pedidos.pedirDinero).toHaveBeenCalledWith(ana, { handle: "carlos", stroops: 125_000_000n, concepto: "Libros", dias: 3 });
    expect((await pedir.POST(post({ handle: "carlos", concepto: "Libros" }))).status).toBe(400);
  });

  it("lista y rechaza", async () => {
    expect(await (await pedir.GET()).json()).toEqual({ recibidos: [], enviados: [] });
    const res = await rechazar.POST(post({}), { params: Promise.resolve({ codigo: "Abcdefghij" }) });
    expect(res.status).toBe(200);
    expect(pedidos.rechazarPedido).toHaveBeenCalledWith(ana, "Abcdefghij", undefined);
  });
});

describe("/api/familia/garantes", () => {
  it("lista los familiares que pueden respaldar; sin sesión, 401", async () => {
    expect((await (await garantes.GET()).json()).garantes).toHaveLength(1);
    expect(garantesPosibles).toHaveBeenCalledWith(ana);
    sesion.mockResolvedValue(null);
    expect((await garantes.GET()).status).toBe(401);
  });
});
