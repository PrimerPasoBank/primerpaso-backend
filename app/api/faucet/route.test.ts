import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", () => ({
  getSessionUser: sesion,
  errorJson: (error: string, status: number) => Response.json({ error }, { status }),
}));

const pedido = (action: string) =>
  new Request("http://x/api/faucet", { method: "POST", body: JSON.stringify({ action, xdr: "AAAA" }) });

describe("faucet en mainnet", () => {
  it("no existe: ni dinero de prueba ni reenvío de transacciones", async () => {
    vi.stubEnv("NEXT_PUBLIC_STELLAR_NETWORK", "PUBLIC");
    vi.resetModules();
    const { POST } = await import("@/app/api/faucet/route");
    for (const action of ["airdrop", "trustline", "submit", "usdc"]) {
      expect((await POST(pedido(action))).status).toBe(404);
    }
    // Ni siquiera llega a mirar la sesión.
    expect(sesion).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
    // Importa la ruta en frío (con el SDK de Stellar) después de cambiar la
    // red: con toda la suite en paralelo puede pasar de los 5 s por defecto.
  }, 30_000);
});

describe("faucet para una cuenta con passkey", () => {
  it("acuña directo a la cuenta C… y no pide trustline", async () => {
    vi.resetModules();
    const acunar = vi.fn(async () => ({ ok: true, hash: "h" }));
    vi.doMock("@/lib/cadena/stellar", async () => ({
      ...(await vi.importActual<object>("@/lib/cadena/stellar")),
      acunarUsdcDePrueba: acunar,
    }));
    const C = "CARM23GWITYWTWWQ7HKAZ74GH4TFO3UI6IBDAN4V2LWQMD6P3VGJSAK6";
    sesion.mockResolvedValue({ wallet: C });
    const { POST } = await import("@/app/api/faucet/route");
    expect((await POST(pedido("usdc"))).status).toBe(200);
    expect(acunar).toHaveBeenCalledWith(C, 15_000_000_000n);
    expect((await POST(pedido("trustline"))).status).toBe(400);
    vi.doUnmock("@/lib/cadena/stellar");
    sesion.mockReset();
  }, 30_000);
});
