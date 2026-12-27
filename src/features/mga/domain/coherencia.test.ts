import { describe, expect, it } from "vitest";
import type { Dato, ModeloMga, ProductoMga } from "@/db/schema/modelos-mga";
import type { Presupuesto } from "@/db/schema/presupuestos";
import { codigosDnp, hayObservacionesAltas, revisarCoherencia, type ContextoCoherencia, type ProductoDnp } from "./coherencia";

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

/** Los que están en toda MGA, además de la comunidad. */
const FIJOS: ModeloMga["identificacion"]["participantes"] = ["Alcaldía de Pijao", "MinEducación", "ART", "DNP"].map((entidad, i) => ({
  id: `fijo-${i}`, actor: "Nacional", entidad, posicion: "cooperante", interes: "Interés", contribucion: "Contribución",
}));

/** Una preparación sin observaciones: la alternativa elegida, un riesgo mitigado y quién opera con su costo. */
const preparacionCompleta = (): Omit<ModeloMga["preparacion"], "productos"> => ({
  necesidades: [{ id: "n1", bien: "Aulas dotadas", descripcion: "", serie: [{ anio: 2026, oferta: dato(1), demanda: dato(3) }] }] as unknown as ModeloMga["preparacion"]["necesidades"],
  alternativas: [{ id: "al1", nombre: "Dotación nueva", descripcion: "", seleccionada: true, costoInversion: dato(null), motivo: "" }],
  riesgos: [
    { id: "r1", nivel: "proposito", refId: null, tipo: "calendario", descripcion: "Retraso", probabilidad: 2, impacto: 3, efectos: "Clases sin mobiliario", mitigacion: "Entregas por sede", supuesto: "Entrega a tiempo" },
    { id: "r2", nivel: "componente", refId: "p1", tipo: "costos", descripcion: "Alza", probabilidad: 2, impacto: 3, efectos: "", mitigacion: "Precio fijo", supuesto: "Precios estables" },
    { id: "r3", nivel: "actividad", refId: "a1", tipo: "mercado", descripcion: "Sin oferentes", probabilidad: 2, impacto: 3, efectos: "", mitigacion: "Sondeo", supuesto: "Hay oferentes" },
  ],
  operacion: { responsable: "Secretaría de Educación", descripcion: "", costoAnual: dato(5_000_000) },
  beneficios: [],
  analisisTecnico: "Mobiliario con norma técnica",
  factoresLocalizacion: ["poblacion"],
});

/** Un modelo coherente: cada pieza tiene lo que pide la cadena de valor. */
function modelo(
  cambios: Partial<{ ident: Partial<ModeloMga["identificacion"]>; sitios: ModeloMga["sitios"]; productos: ProductoMga[]; preparacion: Partial<ModeloMga["preparacion"]> }> = {},
): ModeloMga {
  return {
    identificacion: {
      alineacion: [],
      problema: { enunciado: "Deserción escolar", magnitud: { ...dato(null), valor: { cantidad: 40, unidad: "estudiantes", anio: 2025 } } },
      causas: [
        { id: "c1", texto: "Aulas sin mobiliario", padreId: null },
        { id: "c2", texto: "Mobiliario dañado", padreId: "c1" },
      ],
      efectos: [],
      participantes: [{ id: "pa", actor: "Otro", entidad: "Estudiantes", posicion: "beneficiario", interes: "Estudiar", contribucion: "Cuidar" }, ...FIJOS],
      indicadoresObjetivo: [{ id: "io", codigoDnp: null, nombre: "Permanencia", unidad: null, meta: dato(1), verificacion: "Informe" }],
      poblacion: { descripcion: "Estudiantes", afectada: dato(500), objetivo: dato(400), caracteristicas: [{ id: "k", categoria: "Femenino", valor: dato(200) }] },
      objetivoGeneral: "Reducir la deserción",
      objetivosEspecificos: [{ id: "o1", texto: "Dotar las aulas", causaIds: ["c1"] }],
      ...cambios.ident,
    },
    sitios: cambios.sitios ?? [{ id: "s1", nombre: "IE Pijao", codigoOficial: null, municipio: "Pijao", coordenadas: [4.33, -75.7], beneficiarios: dato(400) }],
    preparacion: { productos: cambios.productos ?? [producto], ...preparacionCompleta(), ...cambios.preparacion },
    evaluacion: { metodo: null, anioInicio: null, horizonteAnios: null, parametros: null },
    programacion: { metasPorVigencia: [], fuentes: [{ id: "f1", entidad: "Contribuyente", vigencia: 2027, valor: dato(1) }] as unknown as ModeloMga["programacion"]["fuentes"], focalizacion: [], indicadoresGestion: [{ id: "ig", codigoDnp: null, nombre: "Informes de interventoría", unidad: null, meta: dato(1), verificacion: "Informe" }] },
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
      ident: { poblacion: { descripcion: "", afectada: dato(300), objetivo: dato(400), caracteristicas: [{ id: "k", categoria: "Femenino", valor: dato(200) }] } },
      sitios: [{ id: "s1", nombre: "IE Pijao", codigoOficial: null, municipio: "Pijao", coordenadas: [4.33, -75.7], beneficiarios: dato(450) }],
    });
    const observaciones = revisarCoherencia(m, contexto);
    expect(observaciones.map((o) => o.codigo)).toEqual(["objetivo_supera_afectada", "beneficiarios_superan_objetivo"]);
    expect(observaciones[0].detalle).toContain("400");
  });

  it("sin población objetivo lo marca y no compara", () => {
    const m = modelo({ ident: { poblacion: { descripcion: "", afectada: dato(10), objetivo: dato(null), caracteristicas: [{ id: "k", categoria: "Femenino", valor: dato(200) }] } } });
    expect(codigos(m)).toEqual(["sin_poblacion_objetivo"]);
  });

  it("ordena de la más grave a la más leve", () => {
    const m = modelo({ ident: { problema: { enunciado: "", magnitud: { ...dato(null), valor: null } } }, productos: [{ ...producto, indicadores: [] }] });
    expect(revisarCoherencia(m, contexto).map((o) => o.severidad)).toEqual(["alta", "media", "baja"]);
  });
});

describe("lo que pide la MGA", () => {
  /** Un modelo armado antes de que existieran estos campos. */
  const anterior = () => {
    const m = modelo({ ident: { participantes: [], indicadoresObjetivo: undefined, poblacion: { descripcion: "", afectada: dato(500), objetivo: dato(400), caracteristicas: [] } } });
    m.sitios[0].coordenadas = null;
    m.preparacion.riesgos = m.preparacion.riesgos.slice(0, 1).map((r) => ({ ...r, supuesto: undefined }));
    m.preparacion.analisisTecnico = undefined;
    m.preparacion.factoresLocalizacion = undefined;
    m.programacion.indicadoresGestion = undefined;
    return m;
  };

  it("avisa todo lo que falta en un modelo anterior y no bloquea", () => {
    const observaciones = revisarCoherencia(anterior(), contexto);
    expect(observaciones.map((o) => o.codigo)).toEqual([
      "sin_participantes",
      "sin_indicador_objetivo",
      "sin_indicador_gestion",
      "sin_caracteristicas",
      "sin_riesgo_producto",
      "sin_riesgo_actividad",
      "riesgo_sin_supuesto",
      "sin_analisis_tecnico",
      "sin_factores_localizacion",
      "sitio_sin_coordenadas",
    ]);
    expect(hayObservacionesAltas(observaciones)).toBe(false);
  });

  it("no lo pide mientras el modelo no tenga productos", () => {
    const m = anterior();
    m.preparacion.productos = [];
    m.preparacion.riesgos = [];
    expect(codigos(m, { ...contexto, presupuesto: null })).toEqual(["objetivo_sin_producto"]);
  });

  it("junta en una observación lo que se repite por elemento", () => {
    const m = modelo();
    m.preparacion.riesgos = m.preparacion.riesgos.map((r) => ({ ...r, supuesto: "" }));
    m.identificacion.participantes = [{ id: "pa", actor: "Municipal", entidad: "Alcaldía", posicion: "cooperante", interes: "Mejorar", contribucion: "" }, ...FIJOS.slice(1)];
    const observaciones = revisarCoherencia(m, contexto);
    expect(observaciones.map((o) => o.codigo)).toEqual(["sin_beneficiario", "participante_incompleto", "riesgo_sin_supuesto"]);
    expect(observaciones[2].detalle).toBe('Falta el supuesto de "Retraso", "Alza", "Sin oferentes".');
  });

  it("avisa la magnitud y la población afectada que faltan", () => {
    const m = modelo();
    m.identificacion.problema.magnitud.valor = null;
    m.identificacion.poblacion.afectada = dato(null);
    expect(revisarCoherencia(m, contexto).map((o) => o.codigo)).toEqual(["sin_poblacion_afectada", "sin_magnitud"]);
  });

  it("avisa que no hay necesidades ni fuentes de financiación", () => {
    const m = modelo({ preparacion: { necesidades: [] } });
    m.programacion.fuentes = [];
    expect(revisarCoherencia(m, contexto).map((o) => o.codigo)).toEqual(["sin_necesidades", "sin_fuentes"]);
  });

  it("avisa los participantes con datos por confirmar", () => {
    const m = modelo();
    m.identificacion.participantes[1] = { ...FIJOS[0], contribucion: "Recibe la dotación. Contrapartida por confirmar." };
    expect(revisarCoherencia(m, contexto).map((o) => o.detalle)).toEqual(['Hay datos por confirmar de "Alcaldía de Pijao".']);
  });

  it("dice cuáles de los participantes fijos faltan", () => {
    const con = (...entidades: string[]) => {
      const m = modelo();
      m.identificacion.participantes = entidades.map((entidad, i) => ({ ...FIJOS[0], id: `e${i}`, entidad, posicion: "beneficiario" }));
      return revisarCoherencia(m, contexto).map((o) => o.detalle);
    };
    expect(con("Alcaldía de Pijao", "Café del Eje S.A.S.")).toEqual(["Entre los participantes no está el ministerio o la entidad nacional del sector, ni la Agencia de Renovación del Territorio (ART), ni el Departamento Nacional de Planeación (DNP)."]);
    // El DNP es un departamento, pero no la entidad territorial.
    expect(con("Departamento Nacional de Planeación", "Ministerio de Educación", "Agencia de Renovación del Territorio (ART)")).toEqual(["Entre los participantes no está la entidad territorial."]);
    expect(con("Departamento del Quindío", "Mineducación", "ART", "DNP")).toEqual([]);
  });

  it("marca el indicador sin meta y la característica mayor que la población objetivo", () => {
    const m = modelo();
    m.programacion.indicadoresGestion![0].meta = dato(null);
    m.identificacion.poblacion.caracteristicas[0].valor = dato(401);
    expect(codigos(m)).toEqual(["seguimiento_incompleto", "caracteristica_supera_objetivo"]);
  });
});

describe("revisarCoherencia con el catálogo del DNP", () => {
  const sedes: ProductoDnp = {
    codigo: "2201006",
    nombre: "Infraestructura educativa dotada",
    vigente: true,
    indicadores: [
      { codigo: "220100600", nombre: "Sedes dotadas", principal: true },
      { codigo: "220100601", nombre: "Ambientes dotados", principal: false },
    ],
  };
  const catalogo = new Map([[sedes.codigo, sedes]]);
  const conCodigo = { ...producto, codigoDnp: "2201006", indicadores: [{ ...producto.indicadores[0], codigoDnp: "220100600" }] };
  const conCatalogo = (p: ProductoMga) => revisarCoherencia(modelo({ productos: [p] }), { ...contexto, catalogo });

  it("un producto con su código y su indicador principal no deja observaciones", () => {
    expect(conCatalogo(conCodigo)).toEqual([]);
  });

  it("sin catálogo consultado no revisa los códigos", () => {
    expect(codigos(modelo({ productos: [producto] }), { ...contexto, catalogo: null })).toEqual([]);
  });

  it("marca el producto sin código y el código que no existe", () => {
    expect(conCatalogo(producto).map((o) => o.codigo)).toEqual(["producto_sin_codigo"]);
    const inexistente = conCatalogo({ ...conCodigo, codigoDnp: "9999999" });
    expect(inexistente.map((o) => [o.codigo, o.severidad])).toEqual([["codigo_producto_inexistente", "alta"]]);
  });

  it("marca el producto que ya no está vigente", () => {
    const viejo = new Map([[sedes.codigo, { ...sedes, vigente: false }]]);
    expect(codigos(modelo({ productos: [conCodigo] }), { ...contexto, catalogo: viejo })).toEqual(["codigo_producto_no_vigente"]);
  });

  it("avisa que dos productos con el mismo código son uno solo", () => {
    const doble = modelo({ productos: [{ ...producto, codigoDnp: sedes.codigo }, { ...producto, id: "p2", nombre: "Otra dotación", codigoDnp: sedes.codigo }] });
    const aviso = revisarCoherencia(doble, { ...contexto, catalogo }).filter((o) => o.codigo === "producto_repetido");
    expect(aviso).toHaveLength(1);
    expect(aviso[0].detalle).toContain("Otra dotación");
  });

  it("marca el indicador sin código, el de otro producto y la falta del principal", () => {
    const p = {
      ...conCodigo,
      indicadores: [
        { ...producto.indicadores[0], id: "i1", codigoDnp: null },
        { ...producto.indicadores[0], id: "i2", codigoDnp: "220200100" },
        { ...producto.indicadores[0], id: "i3", codigoDnp: "220100601" },
      ],
    };
    expect(conCatalogo(p).map((o) => o.codigo)).toEqual(["indicador_sin_codigo", "indicador_ajeno_al_producto", "sin_indicador_principal"]);
  });

  it("avisa el producto que no es de la línea de la ficha", () => {
    const con = (linea: ContextoCoherencia["linea"]) => revisarCoherencia(modelo({ productos: [conCodigo] }), { ...contexto, catalogo, linea });
    expect(con("educacion")).toEqual([]);
    const fuera = con("cambio_climatico");
    expect(fuera.map((o) => [o.codigo, o.severidad])).toEqual([["producto_fuera_de_linea", "media"], ["faltan_participantes", "media"]]);
    expect(fuera[0].sugerencia).toContain("32 o 4503");
    expect(fuera[1].detalle).toContain("UNGRD");
  });

  it("con el producto elegido, pide la entidad de ese programa y no otra de la línea", () => {
    const riesgo = { ...sedes, codigo: "4503004", nombre: "Atención de emergencias" };
    const con = (entidad: string) => {
      const m = modelo({ productos: [{ ...conCodigo, codigoDnp: "4503004" }] });
      m.identificacion.participantes[2] = { ...FIJOS[1], entidad };
      return revisarCoherencia(m, { ...contexto, catalogo: new Map([["4503004", riesgo]]), linea: "cambio_climatico" }).map((o) => o.codigo);
    };
    expect(con("UNGRD")).toEqual([]);
    expect(con("Ministerio de Ambiente")).toEqual(["faltan_participantes"]);
  });

  it("junta los códigos que usa el modelo, sin repetir", () => {
    expect(codigosDnp(modelo({ productos: [conCodigo, { ...conCodigo, id: "p2" }, producto] }))).toEqual(["2201006"]);
  });

  it("avisa si faltan las causas y los efectos indirectos", () => {
    const directo = { id: "x1", texto: "Directo", padreId: null };
    const m = modelo({ ident: { causas: [{ id: "c1", texto: "Aulas sin mobiliario", padreId: null }], efectos: [directo] } });
    expect(revisarCoherencia(m, contexto).filter((o) => o.codigo === "sin_indirectas")).toHaveLength(2);
    const completo = modelo({ ident: { efectos: [directo, { id: "x2", texto: "Indirecto", padreId: "x1" }] } });
    expect(revisarCoherencia(completo, contexto).filter((o) => o.codigo === "sin_indirectas")).toEqual([]);
  });

  it("un costo de operación en cero necesita su fuente", () => {
    const con = (respaldo: Dato<number>["respaldo"]) =>
      revisarCoherencia(modelo({ preparacion: { operacion: { responsable: "Alcaldía", descripcion: "", costoAnual: { ...dato(0), respaldo } } } }), contexto).map((o) => o.codigo);
    expect(con({ tipo: "sin_respaldo", nota: "Lo asume la Gobernación" })).toContain("operacion_sin_costo");
  });
});
