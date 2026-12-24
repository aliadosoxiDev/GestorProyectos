import { describe, expect, it } from "vitest";
import type { BloqueDocumento, DatosDocumento, DocumentoTecnico } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { cronogramaCompleto, partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { financiado, modeloCoherente } from "@test/fixtures/modelo-mga";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { pesos } from "@/features/presupuesto/domain/pesos";
import { revisarFuentes } from "./domain/fuentes";
import type { SalidaGrupo } from "./schemas";
import {
  arbolObjetivosDelModelo,
  arbolProblemasDelModelo,
  conVistas,
  documentoConDatos,
  marcadoresDesconocidos,
  reemplazarMarcadores,
  tablasVista,
  valoresMarcadores,
  vistasDisponibles,
} from "./vistas";

type Tabla = Extract<BloqueDocumento, { tipo: "tabla" }>;

const tablaDelFormulador: BloqueDocumento = { tipo: "tabla", titulo: "Presupuesto", columnas: ["A", "B"], filas: [["x", "$ 1"]], fuente: "Elaboración propia" };

function modeloCompleto(): ModeloMga {
  const m = modeloCoherente();
  m.identificacion.alineacion = [{ id: "al", instrumento: "municipal", programa: "Educación de calidad", meta: null }];
  m.identificacion.participantes = [
    { id: "pa", actor: "Municipal", entidad: "Alcaldía de Mistrató", posicion: "cooperante", interes: "Mejorar las aulas", contribucion: "Predio" },
  ];
  return m;
}

const datos: DatosDocumento = { modelo: modeloCompleto(), presupuesto: presupuestoCompleto, cronograma: cronogramaCompleto };
const sinDatos: DatosDocumento = { modelo: null, presupuesto: null, cronograma: null };

const titulos = (bloques: BloqueDocumento[]) => bloques.map((b) => (b.tipo === "tabla" ? b.titulo : b.tipo === "vista" ? `vista:${b.cual}` : b.tipo));

describe("vistasDisponibles", () => {
  it("con el modelo y el presupuesto completos, todas", () => {
    expect(vistasDisponibles(datos)).toEqual([
      "alineacion",
      "necesidades",
      "poblacion",
      "alternativas",
      "involucrados",
      "presupuesto",
      "cadena",
      "riesgos",
      "operacion",
      "productos",
      "cronograma",
    ]);
  });

  it("sin participantes ni alineación, esas no", () => {
    const m = modeloCoherente();
    m.identificacion.participantes = [];
    expect(vistasDisponibles({ ...datos, modelo: m })).not.toContain("involucrados");
    expect(vistasDisponibles({ ...datos, modelo: m })).not.toContain("alineacion");
  });

  it("sin datos, ninguna", () => {
    expect(vistasDisponibles(sinDatos)).toEqual([]);
  });
});

describe("tablasVista", () => {
  it("la matriz de riesgos va con nivel, tipo, probabilidad e impacto", () => {
    const m = modeloCompleto();
    m.preparacion.riesgos = m.preparacion.riesgos.slice(0, 1);
    m.preparacion.riesgos.push({
      id: "r2",
      nivel: "actividad",
      refId: "actividad",
      tipo: "costos",
      descripcion: "Alza de precios",
      probabilidad: 4,
      impacto: 2,
      efectos: "",
      mitigacion: "Cotizar al firmar",
    });
    const [riesgos] = tablasVista("riesgos", { ...datos, modelo: m }) as Tabla[];
    expect(riesgos.filas).toEqual([
      ["Objetivo general. De calendario", "Retraso en la entrega", "2 Improbable, 3 Moderado", "Las clases empiezan sin pupitres", "Entregas por sede"],
      ["Actividad: Entrega. De costos", "Alza de precios", "4 Probable, 2 Menor", "Por confirmar", "Cotizar al firmar"],
    ]);
  });

  it("la alternativa del proyecto cuesta el total del presupuesto y la descartada lo que dice el modelo", () => {
    const m = modeloCompleto();
    m.preparacion.alternativas.push({ ...m.preparacion.alternativas[0], id: "otra", nombre: "Reparar", seleccionada: false, motivo: "Dura menos" });
    const [alternativas] = tablasVista("alternativas", { ...datos, modelo: m }) as Tabla[];
    expect(alternativas.filas).toEqual([
      ["Dotación nueva", pesos(calcularPresupuesto(presupuestoCompleto).total), "Seleccionada. Menor costo"],
      ["Reparar", pesos(0), "Descartada. Dura menos"],
    ]);
  });

  it("la oferta y la demanda llevan el déficit calculado", () => {
    const [necesidades] = tablasVista("necesidades", datos) as Tabla[];
    expect(necesidades.filas).toEqual([["Pupitres (pupitres)", "2026", "60", "100", "40"]]);
  });

  it("la operación dice quién la asume, su costo y de dónde sale", () => {
    const [operacion] = tablasVista("operacion", datos) as Tabla[];
    expect(operacion.filas).toEqual([["Secretaría de Educación", "Mantenimiento anual del mobiliario", pesos(2000000), "Confirmado por el equipo"]]);
  });

  it("la cadena de valor va por producto con su objetivo, indicador y meta, y actividades", () => {
    const [cadena] = tablasVista("cadena", datos) as Tabla[];
    expect(cadena.columnas.at(-1)).toBe("Costo");
    expect(cadena.filas[0].slice(0, 3)).toEqual(["Renovar el mobiliario", "Sedes dotadas", "Sedes dotadas: 1 Número"]);
    expect(cadena.filas[0][3]).toMatch(/^Entrega\. Realizar la gerencia del proyecto \(\$/);
    expect(cadena.filas.at(-1)).toEqual(["Total del proyecto", "", "", "", pesos(calcularPresupuesto(presupuestoCompleto).total)]);
    const [sinCostos] = tablasVista("cadena", { ...datos, presupuesto: null }) as Tabla[];
    expect(sinCostos.filas).toEqual([["Renovar el mobiliario", "Sedes dotadas", "Sedes dotadas: 1 Número", "Entrega"]]);
  });

  it("los indicadores del objetivo general y de gestión van en su propia tabla, si los hay", () => {
    const tablas = tablasVista("productos", datos) as Tabla[];
    expect(tablas[1].filas).toEqual([
      ["Objetivo general", "Estudiantes con puesto adecuado", "Porcentaje", "100", "Certificación de la Secretaría de Educación"],
      ["Gestión", "Informes de interventoría realizados (9900G054)", "Número", "8", "Informes de interventoría"],
    ]);
    const m = modeloCompleto();
    delete m.identificacion.indicadoresObjetivo;
    delete m.programacion.indicadoresGestion;
    expect(tablasVista("productos", { ...datos, modelo: m })).toHaveLength(1);
  });

  it("la población lleva la fuente de cada cifra", () => {
    const m = modeloCompleto();
    m.identificacion.poblacion.objetivo = {
      ...m.identificacion.poblacion.objetivo,
      valor: 1387,
      respaldo: { tipo: "con_fuente", cita: { documentoId: "d", versionId: "v", documento: "Certificado de matrícula", pagina: 2, fragmento: "1.387 estudiantes" } },
    };
    m.identificacion.poblacion.afectada = { ...m.identificacion.poblacion.afectada, valor: null };
    const [poblacion] = tablasVista("poblacion", { ...datos, modelo: m }) as Tabla[];
    expect(poblacion.filas).toEqual([
      ["Población afectada", "Por confirmar", "Por confirmar"],
      ["Población objetivo", "1.387", "Certificado de matrícula, pág. 2"],
      ["Femenino", "52", "Confirmado por el equipo"],
    ]);
  });

  it("sin datos para la vista deja un párrafo y no una tabla vacía", () => {
    const m = modeloCoherente();
    m.identificacion.participantes = [];
    expect(tablasVista("involucrados", { ...datos, modelo: m })).toEqual([
      { tipo: "parrafo", texto: "Por confirmar: el proyecto todavía no tiene datos para los involucrados." },
    ]);
  });

  it("las fuentes de las tablas del modelo pasan la revisión de fuentes", () => {
    const tablas = (["alineacion", "poblacion", "involucrados", "cadena", "productos"] as const).flatMap((v) => tablasVista(v, datos));
    const documento: DocumentoTecnico = {
      nombreCorto: "",
      duracionMeses: null,
      capitulos: [{ id: "cadena", bloques: tablas, apartados: [] }],
      arbolProblemas: null,
      arbolObjetivos: null,
      vacios: [],
    };
    expect(revisarFuentes(documento, [])).toEqual([]);
  });
});

describe("marcadores", () => {
  it("pone las cifras del modelo y del presupuesto", () => {
    const valores = valoresMarcadores(datos);
    expect(valores.poblacion_objetivo).toBe("100");
    expect(valores.magnitud_problema).toBe("40 pupitres");
    expect(valores.anio_magnitud).toBe("2026");
    expect(valores.valor_total).toBe(pesos(calcularPresupuesto(presupuestoCompleto).total));
    expect(valores.duracion_meses).toBe("10");
  });

  it("lo que falta queda por confirmar y un marcador desconocido queda a la vista", () => {
    const valores = valoresMarcadores(sinDatos);
    expect(reemplazarMarcadores("Beneficia a {{ poblacion_objetivo }} personas con {{costo}}.", valores)).toBe(
      "Beneficia a por confirmar personas con {{costo}}.",
    );
    expect(marcadoresDesconocidos("{{costo}} y {{valor_total}}")).toEqual(["costo"]);
  });

  it("sin el presupuesto completo no hay valor total", () => {
    const incompleto = { ...presupuestoCompleto, componentes: [{ id: "c1", nombre: "A", partidas: [partida({ valorUnitario: null })] }] };
    expect(valoresMarcadores({ ...datos, presupuesto: incompleto }).valor_total).toBeNull();
  });
});

describe("árboles", () => {
  it("el de problemas sale entero del modelo", () => {
    expect(arbolProblemasDelModelo(modeloCoherente())).toEqual({
      centro: "Mobiliario escolar deteriorado",
      causas: [{ texto: "Sin reposición desde 2010", hijos: [] }],
      efectos: [{ texto: "Deserción", hijos: [] }],
    });
    const sinEfectos = modeloCoherente();
    sinEfectos.identificacion.efectos = [];
    expect(arbolProblemasDelModelo(sinEfectos)).toBeNull();
  });

  it("el de objetivos toma del modelo el centro y los medios, y del formulador los fines", () => {
    const previo = { centro: "Otro", efectos: [{ texto: "Menos deserción", hijos: [] }], causas: [{ texto: "Viejo medio", hijos: ["Comprar pupitres"] }] };
    expect(arbolObjetivosDelModelo(modeloCoherente(), previo)).toEqual({
      centro: "Ambientes escolares adecuados",
      efectos: [{ texto: "Menos deserción", hijos: [] }],
      causas: [{ texto: "Renovar el mobiliario", hijos: ["Comprar pupitres"] }],
    });
    expect(arbolObjetivosDelModelo(modeloCoherente(), null)).toBeNull();
  });
});

describe("documentoConDatos", () => {
  const documento: DocumentoTecnico = {
    nombreCorto: "Mobiliario",
    duracionMeses: 14,
    capitulos: [
      {
        id: "cadena",
        bloques: [{ tipo: "parrafo", texto: "Atiende a {{poblacion_objetivo}} estudiantes." }, { tipo: "vista", cual: "cadena" }],
        apartados: [{ nivel: 2, titulo: "Costo de {{valor_total}}", bloques: [{ tipo: "lista", items: ["Dura {{duracion_meses}} meses"] }] }],
      },
    ],
    arbolProblemas: { centro: "Viejo", causas: [], efectos: [] },
    arbolObjetivos: null,
    vacios: ["Confirmar {{poblacion_afectada}}"],
  };

  it("cambia las vistas por tablas, los marcadores por cifras y pone el árbol y la duración", () => {
    const resuelto = documentoConDatos(documento, datos);
    const [capitulo] = resuelto.capitulos;
    expect(titulos(capitulo.bloques)).toEqual(["parrafo", "Cadena de valor"]);
    expect(capitulo.bloques[0]).toEqual({ tipo: "parrafo", texto: "Atiende a 100 estudiantes." });
    expect(capitulo.apartados[0].titulo).toBe(`Costo de ${pesos(calcularPresupuesto(presupuestoCompleto).total)}`);
    expect(capitulo.apartados[0].bloques[0]).toEqual({ tipo: "lista", items: ["Dura 10 meses"] });
    expect(resuelto.duracionMeses).toBe(10);
    expect(resuelto.arbolProblemas?.centro).toBe("Mobiliario escolar deteriorado");
    expect(resuelto.vacios).toEqual(["Confirmar 120"]);
  });

  it("sin datos deja el árbol y la duración guardados", () => {
    const resuelto = documentoConDatos(documento, null);
    expect(resuelto.arbolProblemas).toEqual(documento.arbolProblemas);
    expect(resuelto.duracionMeses).toBe(14);
    expect(titulos(resuelto.capitulos[0].bloques)).toEqual(["parrafo", "parrafo"]);
  });
});

describe("conVistas", () => {
  const salida: SalidaGrupo = {
    capitulos: [
      {
        id: "presupuesto",
        bloques: [{ tipo: "parrafo", texto: "El proyecto cuesta lo que dice la tabla." }, tablaDelFormulador],
        apartados: [{ nivel: 3, titulo: "Director", bloques: [{ tipo: "parrafo", texto: "Dirige." }, tablaDelFormulador] }],
      },
      { id: "cronograma", bloques: [tablaDelFormulador, { tipo: "parrafo", texto: "Dura diez meses." }], apartados: [] },
      {
        id: "resultados",
        bloques: [],
        apartados: [
          { nivel: 2, titulo: "Impactos a corto plazo", bloques: [{ tipo: "parrafo", texto: "Mejora." }] },
          { nivel: 2, titulo: "Productos e indicadores esperados", bloques: [{ tipo: "parrafo", texto: "Así." }, tablaDelFormulador] },
        ],
      },
      { id: "introduccion", bloques: [tablaDelFormulador], apartados: [] },
    ],
    vacios: ["Población por sede"],
  };

  it("cambia las tablas del formulador por vistas después del texto, y deja las de otros capítulos", () => {
    const [presupuesto, cronograma, resultados, introduccion] = conVistas(salida, datos).capitulos;
    expect(titulos(presupuesto.bloques)).toEqual(["parrafo", "vista:presupuesto"]);
    expect(presupuesto.apartados[0].bloques).toEqual([{ tipo: "parrafo", texto: "Dirige." }]);
    expect(titulos(cronograma.bloques)).toEqual(["parrafo", "vista:cronograma"]);
    expect(titulos(resultados.bloques)).toEqual([]);
    expect(titulos(resultados.apartados[1].bloques)).toEqual(["parrafo", "vista:productos"]);
    expect(introduccion.bloques).toEqual([tablaDelFormulador]);
  });

  it("sin datos para una vista deja lo que escribió el formulador", () => {
    const [presupuesto] = conVistas(salida, sinDatos).capitulos;
    expect(presupuesto).toEqual(salida.capitulos[0]);
  });

  it("fija la duración del cronograma solo en el planteamiento", () => {
    const planteamiento: SalidaGrupo = { capitulos: [], vacios: [], nombreCorto: "TIC", duracionMeses: 14 };
    expect(conVistas(planteamiento, datos).duracionMeses).toBe(10);
    expect("duracionMeses" in conVistas(salida, datos)).toBe(false);
  });

  it("declara como vacío los ítems sin precio o sin cantidad", () => {
    const incompleto = {
      ...presupuestoCompleto,
      componentes: [{ id: "c1", nombre: "Dotación TIC", partidas: [partida({ cantidad: null }), partida({ id: "p9", concepto: "Tableta", valorUnitario: null })] }],
    };
    expect(conVistas(salida, { ...datos, presupuesto: incompleto }).vacios).toEqual([
      "Población por sede",
      "Precio o cantidad de 2 ítems del presupuesto (Portátil, Tableta). Se completan en el paso de presupuesto de Estructuración.",
    ]);
    expect(conVistas(salida, datos).vacios).toEqual(["Población por sede"]);
  });

  it("con muchos ítems pendientes nombra los primeros y cuenta el resto", () => {
    const partidas = Array.from({ length: 8 }, (_, i) => partida({ id: `p${i}`, concepto: `Ítem ${i + 1}`, valorUnitario: null }));
    const [vacio] = conVistas({ ...salida, vacios: [] }, { ...datos, presupuesto: { ...presupuestoCompleto, componentes: [{ id: "c1", nombre: "A", partidas }] } }).vacios;
    expect(vacio).toContain("8 ítems del presupuesto (Ítem 1, Ítem 2, Ítem 3, Ítem 4, Ítem 5 y 3 otros)");
  });
});

describe("evaluación económica y financiación", () => {
  const parametros = { codigo: "prueba", nombre: "De prueba", tasaDescuento: 0.09, rpcEstandar: 0.8, fuente: "Prueba" };
  const evaluado = (): ModeloMga => {
    const m = financiado(modeloCompleto(), presupuestoCompleto);
    m.evaluacion = { metodo: "costo_eficiencia", anioInicio: 2027, horizonteAnios: 5, parametros: "prueba" };
    return m;
  };

  it("salen cuando el código puede calcular la evaluación y hay fuentes", () => {
    const disponibles = vistasDisponibles({ ...datos, modelo: evaluado(), parametros });
    expect(disponibles.slice(-2)).toEqual(["evaluacion", "financiacion"]);
    expect(vistasDisponibles({ ...datos, modelo: evaluado() })).not.toContain("evaluacion");
  });

  it("la evaluación lleva el flujo, los indicadores, la sensibilidad y los parámetros con su fuente", () => {
    const bloques = tablasVista("evaluacion", { ...datos, modelo: evaluado(), parametros });
    expect(titulos(bloques)).toEqual(["Flujo económico a precios cuenta", "Indicadores de decisión", "Análisis de sensibilidad", "parrafo"]);
    const indicadores = bloques[1] as Tabla;
    expect(indicadores.filas.map((f) => f[0])).toContain("Costo por beneficiario");
    expect(indicadores.filas.find((f) => f[0] === "Tasa social de descuento")?.[1]).toBe("9 %");
    expect((bloques[3] as { texto: string }).texto).toBe("Parámetros: De prueba. Fuente: Prueba.");
  });

  it("las fuentes de financiación van por vigencia con su respaldo, y pasan la revisión de fuentes", () => {
    const [tabla] = tablasVista("financiacion", { ...datos, modelo: evaluado() }) as Tabla[];
    expect(tabla.filas[0]).toEqual(["2027", "Contribuyente", "Obras por impuestos", pesos(calcularPresupuesto(presupuestoCompleto).total), "Confirmado por el equipo"]);
    const documento: DocumentoTecnico = {
      nombreCorto: "",
      duracionMeses: null,
      capitulos: [{ id: "presupuesto", bloques: [tabla, ...tablasVista("evaluacion", { ...datos, modelo: evaluado(), parametros })], apartados: [] }],
      arbolProblemas: null,
      arbolObjetivos: null,
      vacios: [],
    };
    expect(revisarFuentes(documento, [])).toEqual([]);
  });
});
