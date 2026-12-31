import { describe, expect, it } from "vitest";
import {
  MAXIMO_MIEMBROS,
  nombreSugerido,
  motivoDeRechazo,
  motivoAlSalir,
  motivoParaNoPasar,
  motivoParaNoLimitar,
  motivoPorLimite,
  motivoPorPedidosAbiertos,
  puedeVerLimite,
  motivoAlAceptar,
  motivoParaNoInvitar,
  motivoParaNoPedir,
  motivoParaNoQuitar,
  motivoParaNoRespaldar,
  nombreDeFamilia,
  type Miembro,
} from "@/lib/modulos/familia/dominio/familia";

const m = (profile_id: string, role = "member", status = "active"): Miembro => ({
  profile_id,
  role,
  status,
  joined_at: status === "active" ? "2026-12-01" : null,
  created_at: "2026-12-01",
});
const familia = [m("ana", "owner"), m("carlos"), m("luis", "member", "invited")];

describe("nombre", () => {
  it("quita espacios de más y limita a 40", () => {
    expect(nombreDeFamilia("  Los   Rojas ")).toBe("Los Rojas");
    expect(nombreDeFamilia("   ")).toBeNull();
    expect(nombreDeFamilia("x".repeat(41))).toBeNull();
  });
});

describe("invitar", () => {
  it("solo el dueño invita, a alguien que no está", () => {
    expect(motivoParaNoInvitar(familia, "ana", "sofia")).toBeNull();
    expect(motivoParaNoInvitar(familia, "carlos", "sofia")).toMatch(/Solo quien creó la familia/);
    expect(motivoParaNoInvitar(familia, "luis", "sofia")).toBe("No estás en esta familia");
    expect(motivoParaNoInvitar(familia, "ana", "ana")).toBe("Ya estás en tu familia");
    expect(motivoParaNoInvitar(familia, "ana", "carlos")).toBe("Esa persona ya está en tu familia");
    expect(motivoParaNoInvitar(familia, "ana", "luis")).toBe("Ya invitaste a esa persona. Espera a que acepte");
  });

  it("las invitaciones pendientes cuentan para el máximo", () => {
    const llena = [...familia, m("sofia", "member", "invited"), m("diego")];
    expect(llena).toHaveLength(MAXIMO_MIEMBROS);
    expect(motivoParaNoInvitar(llena, "ana", "eva")).toMatch(/ya tiene 5 personas/);
  });
});

describe("quitar", () => {
  it("el dueño quita a otros o cancela invitaciones; nadie más", () => {
    expect(motivoParaNoQuitar(familia, "ana", "carlos")).toBeNull();
    expect(motivoParaNoQuitar(familia, "ana", "luis")).toBeNull();
    expect(motivoParaNoQuitar(familia, "carlos", "ana")).toMatch(/Solo quien creó la familia/);
    expect(motivoParaNoQuitar(familia, "ana", "ana")).toMatch(/Salir de la familia/);
    expect(motivoParaNoQuitar(familia, "ana", "eva")).toBe("Esa persona no está en tu familia");
  });
});

describe("pedir dinero", () => {
  it("solo a un miembro activo de la propia familia", () => {
    expect(motivoParaNoPedir(familia, "carlos", "ana")).toBeNull();
    expect(motivoParaNoPedir(familia, "ana", "luis")).toMatch(/alguien de tu familia/);
    expect(motivoParaNoPedir(familia, "ana", "ana")).toBe("No puedes pedirte dinero a ti");
    expect(motivoParaNoPedir([], "ana", "carlos")).toBe("Crea tu familia para pedir dinero");
  });
});

describe("garante desde la familia", () => {
  it("solo un miembro activo que no soy yo", () => {
    expect(motivoParaNoRespaldar(familia, "carlos", "ana")).toBeNull();
    expect(motivoParaNoRespaldar(familia, "ana", "ana")).toBe("No puedes ser tu propio garante");
    expect(motivoParaNoRespaldar(familia, "ana", "luis")).toMatch(/todavía no aceptó/);
    expect(motivoParaNoRespaldar(familia, "ana", "eva")).toBe("Esa persona no está en tu familia");
    expect(motivoParaNoRespaldar([], "ana", "carlos")).toMatch(/Únete a una familia/);
  });
});

it("explica cada respuesta al aceptar", () => {
  expect(motivoAlAceptar("ok")).toBeNull();
  expect(motivoAlAceptar("ya_en_otra")).toMatch(/Ya estás en una familia/);
  expect(motivoAlAceptar("llena")).toMatch(/5 personas/);
  expect(motivoAlAceptar("sin_invitacion")).toBe("Esta invitación ya no existe");
});

describe("nombre sugerido para la familia", () => {
  it("usa el apellido paterno: el penúltimo si hay tres palabras o más, el último si hay dos", () => {
    expect(nombreSugerido("Ana María Rojas Quispe")).toBe("Familia Rojas");
    expect(nombreSugerido("Carlos Mamani Condori")).toBe("Familia Mamani");
    expect(nombreSugerido("Luis Pérez")).toBe("Familia Pérez");
  });

  it("limpia espacios y mayúsculas", () => {
    expect(nombreSugerido("  sofía   GUTIÉRREZ  ")).toBe("Familia Gutiérrez");
  });

  it("sin apellido no sugiere nada", () => {
    expect(nombreSugerido("Ana")).toBeNull();
    expect(nombreSugerido("")).toBeNull();
    expect(nombreSugerido(null)).toBeNull();
  });

  it("lo sugerido siempre es un nombre válido de familia", () => {
    expect(nombreSugerido("Ana " + "x".repeat(60))).toBeNull();
  });
});

describe("motivo al rechazar un pedido", () => {
  it("se limpia y, vacío, no hay motivo", () => {
    expect(motivoDeRechazo("  Ya te   pagué ")).toBe("Ya te pagué");
    expect(motivoDeRechazo("   ")).toBeNull();
    expect(motivoDeRechazo(undefined)).toBeNull();
  });

  it("se corta a 140 caracteres", () => {
    expect(motivoDeRechazo("a".repeat(200))).toHaveLength(140);
  });
});

describe("pasar la administración y salir", () => {
  const fila = (profile_id: string, role: string, status = "active") => ({ profile_id, role, status, joined_at: status === "active" ? "x" : null, created_at: "x" });
  const fam = [fila("ana", "owner"), fila("carlos", "member"), fila("luis", "member", "invited")];

  it("solo el dueño la pasa, a un miembro activo que no sea él", () => {
    expect(motivoParaNoPasar(fam, "ana", "carlos")).toBeNull();
    expect(motivoParaNoPasar(fam, "carlos", "ana")).toBe("Solo quien administra la familia puede pasar la administración");
    expect(motivoParaNoPasar(fam, "ana", "ana")).toBe("Ya administras la familia");
    expect(motivoParaNoPasar(fam, "ana", "luis")).toBe("Esa persona todavía no aceptó tu invitación a la familia");
    expect(motivoParaNoPasar(fam, "ana", "rosa")).toBe("Esa persona no está en tu familia");
  });

  it("al salir, cada respuesta de la base dice qué hacer", () => {
    expect(motivoAlSalir("ok")).toBeNull();
    expect(motivoAlSalir("debe_pasar")).toBe("Antes de salir, elige quién va a administrar la familia");
    expect(motivoAlSalir("no_es_miembro")).toBe("Ya no estás en esa familia");
  });
});

describe("límite mensual por miembro", () => {
  const fila = (profile_id: string, role: string, status = "active") => ({ profile_id, role, status, joined_at: status === "active" ? "x" : null, created_at: "x" });
  const fam = [fila("ana", "owner"), fila("carlos", "member"), fila("luis", "member", "invited")];
  const usd = (n: number) => BigInt(Math.round(n * 1e7));

  it("solo el dueño lo pone, y solo a un miembro activo que no sea él", () => {
    expect(motivoParaNoLimitar(fam, "ana", "carlos")).toBeNull();
    expect(motivoParaNoLimitar(fam, "carlos", "ana")).toBe("Solo quien administra la familia puede poner límites");
    expect(motivoParaNoLimitar(fam, "ana", "ana")).toBe("Quien administra la familia no tiene límite");
    expect(motivoParaNoLimitar(fam, "ana", "luis")).toBe("Esa persona todavía no aceptó tu invitación a la familia");
    expect(motivoParaNoLimitar(fam, "ana", "rosa")).toBe("Esa persona no está en tu familia");
  });

  it("sin límite, o dentro del límite, se puede pedir", () => {
    expect(motivoPorLimite({ limite: null, pedido: usd(900), monto: usd(900) })).toBeNull();
    expect(motivoPorLimite({ limite: usd(50), pedido: usd(30), monto: usd(20) })).toBeNull();
  });

  it("un pedido que pasa el límite se frena y dice cuánto queda", () => {
    expect(motivoPorLimite({ limite: usd(50), pedido: usd(30), monto: usd(25) })).toBe(
      "Tu familia te puso un límite de $ 50,00 al mes para pedir. Este mes te quedan $ 20,00",
    );
    expect(motivoPorLimite({ limite: usd(50), pedido: usd(50), monto: usd(1) })).toBe(
      "Tu familia te puso un límite de $ 50,00 al mes para pedir y ya lo usaste. Se renueva el 1 del mes que viene",
    );
  });
});

describe("reglas que antes vivían en la aplicación", () => {
  const fila = (profile_id: string, role: string, limite: number | null = null) => ({
    profile_id, role, status: "active", joined_at: "x", created_at: "x", monthly_limit_stroops: limite,
  });
  const fam = [fila("ana", "owner"), fila("carlos", "member", 500), fila("luis", "member", 300), fila("sofia", "member")];

  it("el límite de alguien lo ven el dueño y esa persona; sin límite no hay nada que ver", () => {
    expect(puedeVerLimite(fam, "ana", fam[1])).toBe(true);
    expect(puedeVerLimite(fam, "carlos", fam[1])).toBe(true);
    expect(puedeVerLimite(fam, "luis", fam[1])).toBe(false);
    expect(puedeVerLimite(fam, "ana", fam[3])).toBe(false);
  });

  it("con 10 pedidos abiertos no se pide otro", () => {
    expect(motivoPorPedidosAbiertos(9)).toBeNull();
    expect(motivoPorPedidosAbiertos(10)).toBe("Tienes 10 pedidos abiertos. Espera a que te respondan o cancela alguno");
  });
});
