import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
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
