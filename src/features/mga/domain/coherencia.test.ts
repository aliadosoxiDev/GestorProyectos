import { describe, expect, it } from "vitest";
import type { Dato, ModeloMga, ProductoMga } from "@/db/schema/modelos-mga";
import type { Presupuesto } from "@/db/schema/presupuestos";
import { hayObservacionesAltas, revisarCoherencia, type ContextoCoherencia } from "./coherencia";

const dato = (valor: number | null): Dato<number> => ({
  valor,
  respaldo: { tipo: "sin_respaldo", nota: null },
  actualizadoPor: null,
  actualizadoEn: "2026-12-18T00:00:00.000Z",
});

const producto: ProductoMga = {
  id: "p1",
  objetivoId: "o1",
  codigoDnp: null,
  nombre: "Sedes dotadas",
  unidad: "Número",
  sitioIds: ["s1"],
  componenteId: "k1",
  indicadores: [{ id: "i1", codigoDnp: null, nombre: "Sedes dotadas", unidad: "Número", meta: dato(3) }],
  actividades: [{ id: "a1", nombre: "Comprar mobiliario", etapa: "inversion", cronogramaId: "cr1" }],
};

/** Un modelo coherente: cada pieza tiene lo que pide la cadena de valor. */
function modelo(cambios: Partial<{ ident: Partial<ModeloMga["identificacion"]>; sitios: ModeloMga["sitios"]; productos: ProductoMga[] }> = {}): ModeloMga {
  return {
    identificacion: {
      alineacion: [],
      problema: { enunciado: "Deserción escolar", magnitud: { ...dato(null), valor: null } },
      causas: [
        { id: "c1", texto: "Aulas sin mobiliario", padreId: null },
        { id: "c2", texto: "Mobiliario dañado", padreId: "c1" },
      ],
      efectos: [],
      participantes: [],
      poblacion: { descripcion: "Estudiantes", afectada: dato(500), objetivo: dato(400), caracteristicas: [] },
      objetivoGeneral: "Reducir la deserción",
      objetivosEspecificos: [{ id: "o1", texto: "Dotar las aulas", causaIds: ["c1"] }],
      ...cambios.ident,
    },
    sitios: cambios.sitios ?? [{ id: "s1", nombre: "IE Pijao", codigoOficial: null, municipio: "Pijao", coordenadas: null, beneficiarios: dato(400) }],
    preparacion: { productos: cambios.productos ?? [producto] },
  };
}

const presupuesto = { componentes: [{ id: "k1", nombre: "Dotación", partidas: [] }] } as unknown as Presupuesto;
const contexto: ContextoCoherencia = { municipios: ["Pijao"], presupuesto };
const codigos = (m: ModeloMga, c: ContextoCoherencia = contexto) => revisarCoherencia(m, c).map((o) => o.codigo);

describe("revisarCoherencia", () => {
  it("un modelo completo no tiene observaciones", () => {
    expect(revisarCoherencia(modelo(), contexto)).toEqual([]);
  });

  it("marca la causa directa sin objetivo, pero no la indirecta", () => {
    const m = modelo({ ident: { objetivosEspecificos: [{ id: "o1", texto: "Dotar las aulas", causaIds: [] }] } });
    const observaciones = revisarCoherencia(m, contexto);
    expect(observaciones.filter((o) => o.codigo === "causa_sin_objetivo").map((o) => o.refId)).toEqual(["c1"]);
    expect(hayObservacionesAltas(observaciones)).toBe(true);
  });

  it("marca el objetivo sin producto y el producto sin objetivo", () => {
    expect(codigos(modelo({ productos: [{ ...producto, objetivoId: null }] }))).toEqual(
      expect.arrayContaining(["objetivo_sin_producto", "producto_sin_objetivo"]),
    );
  });

  it("marca el producto sin indicador, sin actividades, sin sitio y sin componente", () => {
    const vacio = { ...producto, indicadores: [], actividades: [], sitioIds: [], componenteId: null };
    expect(codigos(modelo({ productos: [vacio] }))).toEqual(
      expect.arrayContaining(["producto_sin_indicador", "producto_sin_actividades", "producto_sin_sitio", "producto_sin_componente", "componente_sin_producto"]),
    );
  });

  it("sin presupuesto no pide componente", () => {
    expect(codigos(modelo({ productos: [{ ...producto, componenteId: null }] }), { municipios: ["Pijao"], presupuesto: null })).toEqual([]);
  });

  it("marca el indicador sin meta", () => {
    const sinMeta = { ...producto, indicadores: [{ ...producto.indicadores[0], meta: dato(null) }] };
    expect(codigos(modelo({ productos: [sinMeta] }))).toEqual(["indicador_sin_meta"]);
  });

  it("marca el sitio en un municipio que no es del proyecto", () => {
    expect(codigos(modelo(), { ...contexto, municipios: ["Génova"] })).toEqual(["sitio_fuera_del_proyecto"]);
  });

  it("compara la población objetivo con la afectada y con los beneficiarios de los sitios", () => {
    const m = modelo({
      ident: { poblacion: { descripcion: "", afectada: dato(300), objetivo: dato(400), caracteristicas: [] } },
      sitios: [{ id: "s1", nombre: "IE Pijao", codigoOficial: null, municipio: "Pijao", coordenadas: null, beneficiarios: dato(450) }],
    });
    const observaciones = revisarCoherencia(m, contexto);
    expect(observaciones.map((o) => o.codigo)).toEqual(["objetivo_supera_afectada", "beneficiarios_superan_objetivo"]);
    expect(observaciones[0].detalle).toContain("400");
  });

  it("sin población objetivo lo marca y no compara", () => {
    const m = modelo({ ident: { poblacion: { descripcion: "", afectada: dato(10), objetivo: dato(null), caracteristicas: [] } } });
    expect(codigos(m)).toEqual(["sin_poblacion_objetivo"]);
  });

  it("ordena de la más grave a la más leve", () => {
    const m = modelo({ ident: { problema: { enunciado: "", magnitud: { ...dato(null), valor: null } } }, productos: [{ ...producto, indicadores: [] }] });
    expect(revisarCoherencia(m, contexto).map((o) => o.severidad)).toEqual(["alta", "media"]);
  });
});
