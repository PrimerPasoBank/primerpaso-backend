import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const sesion = vi.fn();
vi.mock("@/lib/seguridad/auth", async (original) => ({
  ...(await original<typeof import("@/lib/seguridad/auth")>()),
  getSessionUser: sesion,
}));
const { GET } = await import("@/app/api/auth/me/route");

const ahora = Math.floor(Date.now() / 1000);
const usuario = (role: string, metodo: string) => ({
  id: "u1",
  email: "a@example.test",
  fullName: null,
  handle: "ana",
  role,
  esStaff: role === "operator" || role === "admin",
  estudiante: null,
  kycStatus: null,
  kycMotivo: null,
  wallet: "GABC",
  sesion: { aal: "aal1", metodos: [{ method: metodo, timestamp: ahora }] },
  mfaConfigurado: false,
});

describe("/api/auth/me", () => {
  beforeEach(() => vi.unstubAllEnvs());

  it("sin sesión devuelve user null y no se guarda en caché", async () => {
    sesion.mockResolvedValueOnce(null);
    const res = await GET();
    expect(await res.json()).toEqual({ user: null });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("al staff que entró con Google lo marca para cerrar su sesión", async () => {
    sesion.mockResolvedValueOnce(usuario("operator", "oauth"));
    const { user } = await (await GET()).json();
    expect(user.staff).toEqual({ ok: false, codigo: "STAFF_SIN_GOOGLE" });
    expect(user.pasoPendiente).toBeNull();
  });

  it("informa si el MFA del staff es obligatorio", async () => {
    vi.stubEnv("REQUIRE_STAFF_MFA", "true");
    sesion.mockResolvedValueOnce(usuario("admin", "password"));
    const { user } = await (await GET()).json();
    expect(user.exigirMfa).toBe(true);
    expect(user.staff).toEqual({ ok: false, codigo: "MFA_REQUERIDO" });
  });

  it("a un cliente lo deja pasar", async () => {
    sesion.mockResolvedValueOnce(usuario("personal", "password"));
    const { user } = await (await GET()).json();
    expect(user.staff).toEqual({ ok: true });
    expect(user.exigirMfa).toBe(false);
  });
});
