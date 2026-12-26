import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const crear = vi.fn((url: string) => ({ url }));
vi.mock("@supabase/supabase-js", () => ({ createClient: crear }));
const principal = { url: "principal" };
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => principal }));

const { supabaseLectura } = await import("./lectura");

afterEach(() => {
  vi.unstubAllEnvs();
  crear.mockClear();
});

describe("supabaseLectura", () => {
  it("sin réplica configurada usa la base principal", () => {
    vi.stubEnv("SUPABASE_READ_URL", "");
    expect(supabaseLectura()).toBe(principal);
    expect(crear).not.toHaveBeenCalled();
  });

  it("con réplica crea un solo cliente hacia su URL y lo reutiliza", () => {
    vi.stubEnv("SUPABASE_READ_URL", "https://replica.example.test");
    vi.stubEnv("SUPABASE_SECRET_KEY", "clave");
    const a = supabaseLectura();
    expect(supabaseLectura()).toBe(a);
    expect(crear).toHaveBeenCalledTimes(1);
    expect(crear.mock.calls[0][0]).toBe("https://replica.example.test");
  });

  it("rechaza una URL que no es https", () => {
    vi.stubEnv("SUPABASE_READ_URL", "http://replica.example.test");
    expect(() => supabaseLectura()).toThrow("https");
  });
});
