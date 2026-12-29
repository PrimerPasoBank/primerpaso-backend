import { describe, expect, it } from "vitest";
import { cabecerasCors, origenesPermitidos, respuestaDeIngreso, tokenBearer } from "@/lib/seguridad/cliente-http";

describe("tokenBearer", () => {
  it("lee el token de Authorization", () => {
    expect(tokenBearer("Bearer eyJ.abc.def")).toBe("eyJ.abc.def");
  });
  it.each([null, "", "Basic abc", "Bearer", "Bearer a b", "bearer x y"])("rechaza %j", (v) => {
    expect(tokenBearer(v)).toBeNull();
  });
});

describe("CORS", () => {
  const permitidos = origenesPermitidos(" https://primerpaso.app/ , http://localhost:3000 ,");

  it("normaliza la lista de orígenes", () => {
    expect(permitidos).toEqual(["https://primerpaso.app", "http://localhost:3000"]);
  });

  it("permite solo los orígenes de la lista, con credenciales", () => {
    const h = cabecerasCors("https://primerpaso.app", permitidos);
    expect(h["Access-Control-Allow-Origin"]).toBe("https://primerpaso.app");
    expect(h["Access-Control-Allow-Credentials"]).toBe("true");
    expect(h["Access-Control-Allow-Headers"]).toContain("Authorization");
  });

  it("deja leer a la web el nombre del CSV, si quedó recortado y Server-Timing", () => {
    const expuestas = cabecerasCors("https://primerpaso.app", permitidos)["Access-Control-Expose-Headers"].split(", ");
    expect(expuestas).toEqual(expect.arrayContaining(["Content-Disposition", "X-Filas", "X-Recortado", "Server-Timing"]));
  });

  it.each([null, "https://evil.example", "https://primerpaso.app.evil.example"])("no da permiso a %j", (o) => {
    expect(cabecerasCors(o, permitidos)).toEqual({});
  });

  it("sin CORS_ORIGINS no se permite ningún origen", () => {
    expect(cabecerasCors("https://primerpaso.app", origenesPermitidos(""))).toEqual({});
  });
});

describe("respuestaDeIngreso", () => {
  const sesion = { access_token: "a", refresh_token: "r", expires_at: 1 };
  const pedido = (h: Record<string, string> = {}) => new Request("http://x/api/auth/login", { headers: h });

  it("a la web no le devuelve tokens: le basta la cookie", async () => {
    expect(await respuestaDeIngreso(pedido(), sesion).json()).toEqual({ ok: true });
  });

  it("a la app le devuelve los tokens y prohíbe guardarlos en caché", async () => {
    const r = respuestaDeIngreso(pedido({ "X-Cliente": "app" }), sesion);
    expect(await r.json()).toEqual({ ok: true, sesion });
    expect(r.headers.get("cache-control")).toBe("no-store");
  });
});
