import { describe, expect, it } from "vitest";
import { configCuenta } from "./config";

describe("configuración de cuentas con passkey", () => {
  it("usa los contratos de OpenZeppelin y el dominio del frontend por defecto", () => {
    const c = configCuenta({ FRONTEND_URL: "https://app.primerpaso.bo/" });
    expect(c.wasmHash).toBe("c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1");
    expect(c.rpId).toBe("app.primerpaso.bo");
    expect(c.origenes).toEqual(["https://app.primerpaso.bo"]);
  });

  it("acepta varios orígenes (web y app) y un rpId propio", () => {
    const c = configCuenta({
      PASSKEY_RP_ID: "primerpaso.bo",
      PASSKEY_ORIGINS: "https://primerpaso.bo/, android:apk-key-hash:abc",
    });
    expect(c.rpId).toBe("primerpaso.bo");
    expect(c.origenes).toEqual(["https://primerpaso.bo", "android:apk-key-hash:abc"]);
  });

  it("rechaza un WASM o un verificador mal escritos", () => {
    expect(() => configCuenta({ ACCOUNT_WASM_HASH: "abc" })).toThrow(/ACCOUNT_WASM_HASH/);
    expect(() => configCuenta({ WEBAUTHN_VERIFIER: "GABC" })).toThrow(/WEBAUTHN_VERIFIER/);
  });
});
