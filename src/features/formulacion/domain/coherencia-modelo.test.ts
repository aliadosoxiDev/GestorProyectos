import { describe, expect, it } from "vitest";
import type { DocumentoTecnico } from "@/db/schema";
import { observacionesDelModelo, revisarMarcadores } from "./coherencia-modelo";

describe("observacionesDelModelo", () => {
  it("lleva cada comprobación al capítulo donde se ve, con su severidad y marcada como del modelo", () => {
    const [o] = observacionesDelModelo([
      { codigo: "producto_sin_indicador", severidad: "alta", detalle: "El producto no tiene indicador.", sugerencia: "Agrégale uno.", refId: "p1" },
    ]);
    expect(o).toEqual({
      capitulo: "cadena",
      severidad: "alta",
      detalle: "Modelo MGA: El producto no tiene indicador.",
      sugerencia: "Agrégale uno. Se corrige en el modelo MGA, y el documento toma el cambio al volver a armarse.",
      origen: "modelo",
    });
  });
});

describe("revisarMarcadores", () => {
  const documento: DocumentoTecnico = {
    nombreCorto: "Sedes",
    duracionMeses: 10,
    capitulos: [
      { id: "problema", bloques: [{ tipo: "parrafo", texto: "Son {{poblacion_objetivo}} y {{costo_por_alumno}}." }], apartados: [] },
      { id: "justificacion", bloques: [{ tipo: "lista", items: ["Sin marcadores."] }], apartados: [] },
    ],
    arbolProblemas: null,
    arbolObjetivos: null,
    vacios: [],
  };
  const desconocidos = (texto: string) => [...texto.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).filter((n) => n !== "poblacion_objetivo");

  it("observa solo los capítulos con marcadores que el código no reemplaza", () => {
    const observaciones = revisarMarcadores(documento, desconocidos);
    expect(observaciones).toHaveLength(1);
    expect(observaciones[0]).toMatchObject({ capitulo: "problema", severidad: "media" });
    expect(observaciones[0].detalle).toContain("{{costo_por_alumno}}");
  });
});
