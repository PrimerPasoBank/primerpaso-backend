import { describe, expect, it } from "vitest";
import { normalizarHandle, sugerirHandle, validarHandle } from "@/lib/cuenta/usuario";

describe("@usuario", () => {
  it("acepta lo que la gente escribe y lo guarda en minúsculas", () => {
    expect(normalizarHandle("  @Ana_Rojas ")).toBe("ana_rojas");
    expect(validarHandle("@Carlos21")).toEqual({ ok: true, handle: "carlos21" });
  });

  it.each(["", "@", "an", "1ana", "_ana", "ana rojas", "ana-rojas", "añá", "a".repeat(21)])("rechaza %j", (texto) => {
    expect(validarHandle(texto).ok).toBe(false);
  });

  it.each(["soporte", "Admin", "primerpaso", "soporte_pp", "primerpaso_bo", "s0porte", "adm1n"])("reserva %j para el equipo", (texto) => {
    expect(validarHandle(texto).ok).toBe(false);
  });

  it.each(["administradora_ana", "pagola", "bancaleon"])("no bloquea de más: %j", (texto) => {
    expect(validarHandle(texto).ok).toBe(true);
  });

  it("sugiere uno válido a partir del nombre, o nada", () => {
    expect(sugerirHandle("María José Quispe Ñahui")).toBe("maria_jose");
    expect(sugerirHandle("Li")).toBe("");
    expect(sugerirHandle(null)).toBe("");
  });
});
