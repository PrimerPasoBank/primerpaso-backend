import { describe, expect, it } from "vitest";
import { revisarLimiteDiario, usdAStroops } from "@/lib/pagos/limite-diario";

const USD = 10_000_000n;

describe("usdAStroops", () => {
  it("convierte el numeric de la base sin float", () => {
    expect(usdAStroops(1000)).toBe(1000n * USD);
    expect(usdAStroops("250.5")).toBe(2505n * USD / 10n);
    expect(usdAStroops("0.01")).toBe(USD / 100n);
  });
});

describe("revisarLimiteDiario", () => {
  it("deja pasar justo hasta el límite", () => {
    expect(revisarLimiteDiario({ enviado: 900n * USD, monto: 100n * USD, limiteUsd: 1000 })).toBeNull();
  });

  it("si se pasa dice cuánto le queda hoy", () => {
    const m = revisarLimiteDiario({ enviado: 900n * USD, monto: 150n * USD, limiteUsd: 1000 });
    expect(m).toMatch(/hasta \$ 1\.000,00 cada 24 horas/);
    expect(m).toMatch(/te quedan \$ 100,00/);
  });

  it("si ya llegó, dice cuándo puede volver a enviar", () => {
    expect(revisarLimiteDiario({ enviado: 1000n * USD, monto: USD, limiteUsd: "1000.00" })).toMatch(/ya llegaste.*mañana/);
  });
});
