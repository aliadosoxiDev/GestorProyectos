import { describe, expect, it } from "vitest";
import { leerConTope } from "./leer-con-tope";

/** Una respuesta que entrega el cuerpo en trozos y anota si se canceló. */
function respuesta(trozos: number[], cabeceras: Record<string, string> = {}) {
  const estado = { leidos: 0, cancelada: false };
  const cuerpo = new ReadableStream<Uint8Array>({
    pull(control) {
      const tam = trozos[estado.leidos++];
      if (tam === undefined) control.close();
      else control.enqueue(new Uint8Array(tam).fill(estado.leidos));
    },
    cancel() {
      estado.cancelada = true;
    },
  });
  return { res: new Response(cuerpo, { headers: cabeceras }), estado };
}

describe("leerConTope", () => {
  it("devuelve el cuerpo entero si cabe", async () => {
    const { res } = respuesta([3, 2]);
    expect(Array.from(await leerConTope(res, "a.pdf", 5))).toEqual([1, 1, 1, 2, 2]);
  });

  it("no descarga nada si el tamaño declarado ya pasa el tope", async () => {
    const { res, estado } = respuesta([3], { "content-length": "6" });
    await expect(leerConTope(res, "grande.pdf", 5)).rejects.toThrow("El archivo grande.pdf supera el límite");
    expect(estado.leidos).toBe(0);
  });

  it("corta en cuanto lo leído pasa el tope, aunque no lo haya declarado", async () => {
    const { res, estado } = respuesta([3, 3, 3]);
    await expect(leerConTope(res, "sin-tamano.pdf", 5)).rejects.toThrow("supera el límite");
    expect(estado.cancelada).toBe(true);
    expect(estado.leidos).toBeLessThan(3);
  });
});
