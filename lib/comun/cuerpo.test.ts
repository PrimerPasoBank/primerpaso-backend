import { describe, expect, it } from "vitest";
import { leerJson, MAXIMO_JSON } from "./cuerpo";

const post = (cuerpo?: BodyInit, headers: Record<string, string> = {}) =>
  new Request("http://x/api", { method: "POST", body: cuerpo, headers, duplex: "half" } as RequestInit);

/** Cuerpo en partes y sin Content-Length, como llega un envío por trozos. */
const porPartes = (partes: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const p of partes) c.enqueue(new TextEncoder().encode(p));
      c.close();
    },
  });

describe("leerJson", () => {
  it("devuelve el JSON del cuerpo", async () => {
    expect(await leerJson(post(JSON.stringify({ monto: 10, nota: "ñandú" })))).toEqual({ monto: 10, nota: "ñandú" });
    expect(await leerJson(post(porPartes(['{"a":', "1}"])))).toEqual({ a: 1 });
  });

  it("sin cuerpo o con JSON inválido devuelve el valor vacío pedido", async () => {
    expect(await leerJson(post())).toEqual({});
    expect(await leerJson(post("{no"))).toEqual({});
    expect(await leerJson(post("{no"), null)).toBeNull();
  });

  it("rechaza con 413 si el Content-Length declarado pasa el tope", async () => {
    await expect(leerJson(post("{}", { "content-length": String(MAXIMO_JSON + 1) }))).rejects.toMatchObject({ status: 413 });
  });

  it("corta la lectura en cuanto pasa el tope aunque no declare el largo", async () => {
    const grande = porPartes(['{"x":"', "a".repeat(40), "a".repeat(40), '"}']);
    await expect(leerJson(post(grande), {}, 64)).rejects.toMatchObject({ status: 413, message: "La solicitud es demasiado grande" });
  });

  it("justo en el tope todavía se lee", async () => {
    const cuerpo = JSON.stringify({ x: "a".repeat(56) });
    expect(cuerpo.length).toBe(64);
    expect(await leerJson(post(cuerpo), {}, 64)).toEqual({ x: "a".repeat(56) });
  });
});
