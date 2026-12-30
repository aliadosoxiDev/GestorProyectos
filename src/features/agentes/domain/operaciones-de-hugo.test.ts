import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { describe, expect, it } from "vitest";
import { operacionesDelModelo } from "./operaciones-de-hugo";

const modelo = modeloCoherente();
const producto = modelo.preparacion.productos[0].id;

describe("operacionesDelModelo", () => {
  it("en un cambio, null deja el campo como está", () => {
    const pedida = { op: "cambiarProducto" as const, id: producto, sitioIds: ["s"], codigoDnp: null, unidad: null, componenteId: null, objetivoId: null };
    expect(operacionesDelModelo([pedida], modelo)).toEqual({ operaciones: [{ op: "cambiarProducto", id: producto, sitioIds: ["s"] }] });
  });

  it("conserva el null que sí dice algo al agregar o al quitar una meta", () => {
    const pedidas = [
      { op: "agregarNodo" as const, arbol: "causas" as const, texto: "Causa", padreId: null },
      { op: "metaVigencia" as const, indicadorId: "i", vigencia: 2027, meta: null },
    ];
    expect(operacionesDelModelo(pedidas, modelo)).toEqual({ operaciones: pedidas });
  });

  it("vacía solo lo que se pide y lo que ese elemento tiene", () => {
    expect(operacionesDelModelo([{ op: "vaciar", id: producto, campos: ["codigoDnp"] }], modelo)).toEqual({ operaciones: [{ op: "cambiarProducto", id: producto, codigoDnp: null }] });
    expect(operacionesDelModelo([{ op: "vaciar", id: "evaluacion", campos: ["parametros"] }], modelo)).toEqual({ operaciones: [{ op: "evaluacion", parametros: null }] });
    expect(operacionesDelModelo([{ op: "vaciar", id: producto, campos: ["padreId"] }], modelo)).toMatchObject({ error: expect.stringContaining("codigoDnp") });
    expect(operacionesDelModelo([{ op: "vaciar", id: "nada", campos: ["unidad"] }], modelo)).toHaveProperty("error");
  });
});
