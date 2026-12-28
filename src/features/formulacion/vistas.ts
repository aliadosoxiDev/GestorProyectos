import type {
  ApartadoDocumento,
  ArbolDocumento,
  BloqueDocumento,
  CapituloDocumento,
  DatosDocumento,
  DocumentoTecnico,
  RamaArbol,
  VistaDocumento,
} from "@/db/schema";
import type { Dato, InstrumentoAlineacion, ModeloMga, NodoArbolMga, ParticipanteMga } from "@/db/schema/modelos-mga";
import { indirectosPorObjetivo } from "@/features/mga/domain/arboles";
import { fuenteEnTexto } from "@/features/mga/domain/respaldo";
import { NOMBRE_TIPO_RIESGO } from "@/features/mga/domain/riesgos";
import { calcularPresupuesto, presupuestoIncompleto } from "@/features/presupuesto/domain/calculo";
import { costosDeCadena } from "@/features/presupuesto/domain/costos-cadena";
import { pesos, pesosEnLetras, porcentaje } from "@/features/presupuesto/domain/pesos";
import { evaluarProyecto, type EvaluacionCalculada } from "@/features/evaluacion-economica/domain/flujo";
import { duracionDelCronograma, plural } from "@/features/presupuesto/texto-agentes";
import { partidasIncompletas, tablaCronograma, tablasPresupuesto } from "./presupuesto";
import type { SalidaGrupo } from "./schemas";

/**
 * El documento técnico como vista de los datos del proyecto
 * (`docs/planes/2026-12-modelo-central-mga.md`, Documentos como vistas). El
 * formulador escribe la prosa y el código pone lo que sale del modelo MGA y
 * del presupuesto:
 *
 * - Las tablas de alineación, necesidades, población, alternativas,
 *   involucrados, presupuesto, cadena de valor, riesgos, operación y
 *   mantenimiento, productos con sus indicadores, cronograma, fuentes de
 *   financiación y evaluación económica. En el documento
 *   guardado son bloques `vista`. Se resuelven al armar el PDF, así un cambio
 *   en el modelo o en el presupuesto llega al documento sin volver a redactar.
 * - Las cifras clave de la prosa, que el formulador escribe como marcadores
 *   (`{{poblacion_objetivo}}`) y se reemplazan con el valor del modelo.
 * - El árbol de problemas entero y, del de objetivos, el centro y los medios
 *   directos. Los fines y los medios indirectos no están en el modelo: siguen
 *   siendo los del formulador.
 */

/** La fuente de las tablas que arma el código con el modelo. Contiene "Elaboración propia" para `revisarFuentes`. */
export const FUENTE_MODELO = "Elaboración propia con el modelo MGA del proyecto";

const POR_CONFIRMAR = "Por confirmar";

/** Dónde va cada vista: el capítulo y, si la tabla es de un apartado, cómo se llama. */
export const VISTAS: Record<VistaDocumento, { capitulo: string; nombre: string; apartado?: RegExp }> = {
  alineacion: { capitulo: "politica", nombre: "la alineación con los instrumentos de planeación" },
  necesidades: { capitulo: "diagnostico", nombre: "la oferta, la demanda y el déficit" },
  poblacion: { capitulo: "poblacion", nombre: "la población afectada y objetivo" },
  alternativas: { capitulo: "alternativa", nombre: "las alternativas de solución" },
  involucrados: { capitulo: "involucrados", nombre: "los involucrados" },
  presupuesto: { capitulo: "presupuesto", nombre: "los costos directos y la estructura de costos" },
  cadena: { capitulo: "cadena", nombre: "la cadena de valor" },
  riesgos: { capitulo: "riesgos", nombre: "la matriz de riesgos" },
  operacion: { capitulo: "sostenibilidad", nombre: "la operación y el mantenimiento" },
  productos: { capitulo: "resultados", nombre: "los productos e indicadores esperados", apartado: /producto/i },
  cronograma: { capitulo: "cronograma", nombre: "el cronograma" },
  evaluacion: { capitulo: "alternativa", nombre: "la evaluación económica de la alternativa (flujo, indicadores y sensibilidad)" },
  financiacion: { capitulo: "presupuesto", nombre: "las fuentes de financiación por vigencia" },
};

const ORDEN_VISTAS = Object.keys(VISTAS) as VistaDocumento[];

const SIN_DATOS: DatosDocumento = { modelo: null, presupuesto: null, cronograma: null };

/** Si los datos alcanzan para la tabla de una vista. Sin ellos, el formulador la escribe como antes. */
export function vistaDisponible(cual: VistaDocumento, { modelo, presupuesto, cronograma, parametros }: DatosDocumento): boolean {
  switch (cual) {
    case "evaluacion":
      return Boolean(modelo && evaluarProyecto({ modelo, presupuesto, cronograma, parametros: parametros ?? null }).estado === "calculada");
    case "financiacion":
      return (modelo?.programacion.fuentes.length ?? 0) > 0;
    case "alineacion":
      return (modelo?.identificacion.alineacion.length ?? 0) > 0;
    case "poblacion": {
      const p = modelo?.identificacion.poblacion;
      return Boolean(p && (p.afectada.valor !== null || p.objetivo.valor !== null || p.caracteristicas.length > 0));
    }
    case "involucrados":
      return (modelo?.identificacion.participantes.length ?? 0) > 0;
    case "presupuesto":
      return presupuesto !== null;
    case "cadena":
      return (modelo?.preparacion.productos.length ?? 0) > 0;
    case "necesidades":
      return (modelo?.preparacion.necesidades.some((n) => n.serie.length > 0) ?? false);
    case "alternativas":
      return (modelo?.preparacion.alternativas.length ?? 0) > 0;
    case "riesgos":
      return (modelo?.preparacion.riesgos.length ?? 0) > 0;
    case "operacion":
      return Boolean(modelo?.preparacion.operacion);
    case "productos":
      return (modelo?.preparacion.productos.some((p) => p.indicadores.length > 0) ?? false);
    case "cronograma":
      return (cronograma?.actividades.length ?? 0) > 0;
  }
}

/** Las vistas que los datos pueden llenar, en el orden del documento. */
export const vistasDisponibles = (datos: DatosDocumento) => ORDEN_VISTAS.filter((v) => vistaDisponible(v, datos));

/* -------------------------------------------------------------------------- */
/*                                   Cifras                                   */
/* -------------------------------------------------------------------------- */

const numero = (n: number) => n.toLocaleString("es-CO", { maximumFractionDigits: 2 });

/** De dónde sale una cifra del modelo, para la columna de fuente. */
const fuenteDato = (d: Dato<unknown>): string => fuenteEnTexto(d) ?? POR_CONFIRMAR;

const valorDato = (d: Dato<number>) => (d.valor === null ? POR_CONFIRMAR : numero(d.valor));

/**
 * Las cifras que el formulador escribe como marcador en la prosa y pone el
 * código: población, magnitud del problema, valor total y duración. Con la
 * descripción que lee el formulador.
 */
export const MARCADORES = {
  poblacion_objetivo: "población objetivo, en personas (solo el número)",
  poblacion_afectada: "población afectada, en personas (solo el número)",
  magnitud_problema: "magnitud actual del problema, con su unidad",
  anio_magnitud: "año de la magnitud del problema",
  valor_total: "valor total del proyecto en pesos, con el signo $",
  valor_total_letras: "valor total del proyecto en letras",
  duracion_meses: "duración del proyecto en meses (solo el número)",
} as const;

export type Marcador = keyof typeof MARCADORES;

const MARCA = /\{\{\s*([a-z_]+)\s*\}\}/g;

/** El valor de cada marcador con estos datos, o null si falta. */
export function valoresMarcadores({ modelo, presupuesto, cronograma }: DatosDocumento): Record<Marcador, string | null> {
  const ident = modelo?.identificacion;
  const magnitud = ident?.problema.magnitud.valor ?? null;
  const total = presupuesto && !presupuestoIncompleto(presupuesto) ? calcularPresupuesto(presupuesto).total : null;
  const meses = duracionDelCronograma(cronograma);
  const cifra = (d: Dato<number> | undefined) => (d && d.valor !== null ? numero(d.valor) : null);
  return {
    poblacion_objetivo: cifra(ident?.poblacion.objetivo),
    poblacion_afectada: cifra(ident?.poblacion.afectada),
    magnitud_problema: magnitud ? `${numero(magnitud.cantidad)} ${magnitud.unidad}` : null,
    anio_magnitud: magnitud ? String(magnitud.anio) : null,
    valor_total: total === null ? null : pesos(total),
    valor_total_letras: total === null ? null : pesosEnLetras(total),
    duracion_meses: meses === null ? null : String(meses),
  };
}

/** Reemplaza los marcadores conocidos por su valor, o por "por confirmar" si falta. Uno desconocido queda a la vista. */
export function reemplazarMarcadores(texto: string, valores: Record<Marcador, string | null>): string {
  if (!texto.includes("{{")) return texto;
  return texto.replace(MARCA, (marca, nombre: string) =>
    nombre in valores ? (valores[nombre as Marcador] ?? POR_CONFIRMAR.toLowerCase()) : marca,
  );
}

/** Los marcadores que no son de `MARCADORES`, para que el validador los vea. */
export function marcadoresDesconocidos(texto: string): string[] {
  return [...texto.matchAll(MARCA)].map((m) => m[1]).filter((n) => !(n in MARCADORES));
}

/* -------------------------------------------------------------------------- */
/*                                   Tablas                                   */
/* -------------------------------------------------------------------------- */

const NOMBRE_INSTRUMENTO: Record<InstrumentoAlineacion, string> = {
  pnd: "Plan Nacional de Desarrollo",
  departamental: "Plan de desarrollo departamental",
  municipal: "Plan de desarrollo municipal",
  sectorial: "Plan sectorial",
  reconstruccion: "Plan de reconstrucción",
};

const NOMBRE_POSICION: Record<ParticipanteMga["posicion"], string> = {
  cooperante: "Cooperante",
  beneficiario: "Beneficiario",
  oponente: "Oponente",
  perjudicado: "Perjudicado",
};

const tabla = (titulo: string, columnas: string[], filas: string[][]): BloqueDocumento => ({ tipo: "tabla", titulo, columnas, filas, fuente: FUENTE_MODELO });

function tablaAlineacion(modelo: ModeloMga): BloqueDocumento {
  return tabla(
    "Alineación con los instrumentos de planeación",
    ["Instrumento", "Programa o estrategia", "Meta"],
    modelo.identificacion.alineacion.map((a) => [NOMBRE_INSTRUMENTO[a.instrumento], a.programa, a.meta ?? POR_CONFIRMAR]),
  );
}

function tablaPoblacion(modelo: ModeloMga): BloqueDocumento {
  const { afectada, objetivo, caracteristicas } = modelo.identificacion.poblacion;
  return tabla("Población afectada y objetivo", ["Concepto", "Personas", "Fuente"], [
    ["Población afectada", valorDato(afectada), fuenteDato(afectada)],
    ["Población objetivo", valorDato(objetivo), fuenteDato(objetivo)],
    ...caracteristicas.map((c) => [c.categoria, valorDato(c.valor), fuenteDato(c.valor)]),
  ]);
}

function tablaInvolucrados(modelo: ModeloMga): BloqueDocumento {
  return tabla(
    "Análisis de involucrados",
    ["Actor", "Entidad", "Posición", "Intereses o expectativas", "Contribución o gestión"],
    modelo.identificacion.participantes.map((p) => [p.actor, p.entidad, NOMBRE_POSICION[p.posicion], p.interes, p.contribucion]),
  );
}

const conCodigo = (nombre: string, codigo: string | null) => (codigo ? `${nombre} (${codigo})` : nombre);

const meta = (d: Dato<number>, unidad: string | null) => (d.valor === null ? POR_CONFIRMAR : [numero(d.valor), unidad].filter(Boolean).join(" "));

/** La cadena de valor. Con presupuesto, con el costo de cada producto y los transversales como actividades del principal. */
function tablaCadena(modelo: ModeloMga, presupuesto: DatosDocumento["presupuesto"]): BloqueDocumento {
  const costos = presupuesto ? costosDeCadena(modelo, presupuesto) : null;
  const costo = (valor: number | null | undefined) => (valor == null ? POR_CONFIRMAR : pesos(valor));
  const objetivos = new Map(modelo.identificacion.objetivosEspecificos.map((o) => [o.id, o.texto]));
  const productos = modelo.preparacion.productos;
  // Por objetivo, en el orden de los objetivos: los productos sin objetivo al final.
  const orden = (id: string | null) => (id === null ? Number.MAX_SAFE_INTEGER : [...objetivos.keys()].indexOf(id));
  return tabla(
    "Cadena de valor",
    ["Objetivo específico", "Producto", "Indicador y meta", "Actividades", ...(costos ? ["Costo"] : [])],
    [...productos
      .toSorted((a, b) => orden(a.objetivoId) - orden(b.objetivoId))
      .map((p) => [
        (p.objetivoId && objetivos.get(p.objetivoId)) || POR_CONFIRMAR,
        conCodigo(p.nombre, p.codigoDnp),
        p.indicadores.length > 0 ? p.indicadores.map((i) => `${conCodigo(i.nombre, i.codigoDnp)}: ${meta(i.meta, i.unidad)}`).join(". ") : POR_CONFIRMAR,
        [...(p.actividades.length > 0 ? p.actividades.map((a) => a.nombre) : [POR_CONFIRMAR]), ...(costos?.productos[p.id].transversales ?? []).map((t) => `${t.nombre} (${costo(t.costo)})`)].join(". "),
        ...(costos ? [costo(costos.productos[p.id].costo)] : []),
      ]),
      ...(costos ? [["Total del proyecto", "", "", "", costo(costos.total)]] : []),
    ],
  );
}

function tablaProductos(modelo: ModeloMga): BloqueDocumento {
  return tabla(
    "Productos e indicadores esperados",
    ["Producto", "Indicador", "Unidad", "Meta"],
    modelo.preparacion.productos.flatMap((p) =>
      p.indicadores.map((i) => [conCodigo(p.nombre, p.codigoDnp), conCodigo(i.nombre, i.codigoDnp), i.unidad ?? POR_CONFIRMAR, valorDato(i.meta)]),
    ),
  );
}

/** El indicador del objetivo general y los de gestión. Sin ninguno, nada: la tabla de productos va sola. */
function tablaSeguimiento(modelo: ModeloMga): BloqueDocumento[] {
  const filas = [
    ...(modelo.identificacion.indicadoresObjetivo ?? []).map((i) => ["Objetivo general", i] as const),
    ...(modelo.programacion.indicadoresGestion ?? []).map((i) => ["Gestión", i] as const),
  ].map(([mide, i]) => [mide, conCodigo(i.nombre, i.codigoDnp), i.unidad ?? POR_CONFIRMAR, valorDato(i.meta), i.verificacion || POR_CONFIRMAR]);
  return filas.length > 0 ? [tabla("Indicadores del objetivo general y de gestión", ["Mide", "Indicador", "Unidad", "Meta", "Fuente de verificación"], filas)] : [];
}

function tablaNecesidades(modelo: ModeloMga): BloqueDocumento {
  const celda = (d: Dato<number>) => (d.valor === null ? POR_CONFIRMAR : numero(d.valor));
  return tabla(
    "Oferta, demanda y déficit",
    ["Bien o servicio", "Año", "Oferta", "Demanda", "Déficit"],
    modelo.preparacion.necesidades.flatMap((n) =>
      n.serie.map((s) => [
        n.unidad ? `${n.bien} (${n.unidad})` : n.bien,
        String(s.anio),
        celda(s.oferta),
        celda(s.demanda),
        s.oferta.valor !== null && s.demanda.valor !== null ? numero(s.demanda.valor - s.oferta.valor) : POR_CONFIRMAR,
      ]),
    ),
  );
}

/** Las alternativas: la del proyecto cuesta lo que dice el presupuesto, las otras lo que se fijó en el modelo. */
function tablaAlternativas(modelo: ModeloMga, totalPresupuesto: string | null): BloqueDocumento {
  return tabla(
    "Alternativas de solución",
    ["Alternativa", "Costo de inversión", "Decisión"],
    modelo.preparacion.alternativas.map((a) => [
      a.nombre,
      a.seleccionada ? (totalPresupuesto ?? POR_CONFIRMAR) : a.costoInversion.valor === null ? POR_CONFIRMAR : pesos(a.costoInversion.valor),
      a.seleccionada ? `Seleccionada${a.motivo ? `. ${a.motivo}` : ""}` : `Descartada${a.motivo ? `. ${a.motivo}` : ""}`,
    ]),
  );
}

const PROBABILIDAD = ["Raro", "Improbable", "Moderado", "Probable", "Casi seguro"] as const;
const IMPACTO = ["Insignificante", "Menor", "Moderado", "Mayor", "Catastrófico"] as const;

/** La matriz de riesgos: primero los del objetivo general, luego los de cada producto y sus actividades. */
function tablaRiesgos(modelo: ModeloMga): BloqueDocumento {
  const productos = modelo.preparacion.productos;
  const nombreProducto = new Map(productos.map((p) => [p.id, p.nombre]));
  const nombreActividad = new Map(productos.flatMap((p) => p.actividades.map((a) => [a.id, a.nombre] as const)));
  const orden = (nivel: string) => ["proposito", "componente", "actividad"].indexOf(nivel);
  return tabla(
    "Matriz de riesgos",
    ["Nivel y tipo", "Descripción", "Probabilidad e impacto", "Efectos", "Mitigación"],
    modelo.preparacion.riesgos
      .toSorted((a, b) => orden(a.nivel) - orden(b.nivel))
      .map((r) => {
        const de =
          r.nivel === "proposito"
            ? "Objetivo general"
            : r.nivel === "componente"
              ? `Producto: ${nombreProducto.get(r.refId ?? "") ?? POR_CONFIRMAR}`
              : `Actividad: ${nombreActividad.get(r.refId ?? "") ?? POR_CONFIRMAR}`;
        return [
          `${de}. ${NOMBRE_TIPO_RIESGO[r.tipo]}`,
          r.descripcion,
          `${r.probabilidad} ${PROBABILIDAD[r.probabilidad - 1]}, ${r.impacto} ${IMPACTO[r.impacto - 1]}`,
          r.efectos || POR_CONFIRMAR,
          r.mitigacion || POR_CONFIRMAR,
        ];
      }),
  );
}

function tablaOperacion(modelo: ModeloMga): BloqueDocumento {
  const o = modelo.preparacion.operacion!;
  return tabla("Operación y mantenimiento", ["Responsable", "Qué asume", "Costo anual", "Fuente"], [
    [o.responsable, o.descripcion || POR_CONFIRMAR, o.costoAnual.valor === null ? POR_CONFIRMAR : pesos(o.costoAnual.valor), fuenteDato(o.costoAnual)],
  ]);
}

/**
 * Las tablas de una vista con los datos que hay. Si ya no alcanzan (alguien
 * quitó los participantes del modelo después de redactar), queda un párrafo
 * que lo dice en vez de una tabla vacía.
 */
export function tablasVista(cual: VistaDocumento, datos: DatosDocumento): BloqueDocumento[] {
  const { modelo, presupuesto, cronograma } = datos;
  if (!vistaDisponible(cual, datos)) {
    return [{ tipo: "parrafo", texto: `Por confirmar: el proyecto todavía no tiene datos para ${VISTAS[cual].nombre}.` }];
  }
  switch (cual) {
    case "alineacion":
      return [tablaAlineacion(modelo!)];
    case "poblacion":
      return [tablaPoblacion(modelo!)];
    case "involucrados":
      return [tablaInvolucrados(modelo!)];
    case "presupuesto":
      return tablasPresupuesto(presupuesto!);
    case "cadena":
      return [tablaCadena(modelo!, presupuesto)];
    case "productos":
      return [tablaProductos(modelo!), ...tablaSeguimiento(modelo!)];
    case "necesidades":
      return [tablaNecesidades(modelo!)];
    case "alternativas":
      return [tablaAlternativas(modelo!, valoresMarcadores(datos).valor_total)];
    case "riesgos":
      return [tablaRiesgos(modelo!)];
    case "operacion":
      return [tablaOperacion(modelo!)];
    case "cronograma": {
      const t = tablaCronograma(cronograma);
      return t ? [t] : [];
    }
    case "evaluacion":
      return tablasEvaluacion(evaluarProyecto({ modelo: modelo!, presupuesto, cronograma, parametros: datos.parametros ?? null }) as EvaluacionCalculada);
    case "financiacion":
      return [tablaFinanciacion(modelo!)];
  }
}

const NOMBRE_FUENTE = { oxi: "Obras por impuestos", entidad_territorial: "Entidad territorial", otra: "Otra" } as const;

function tablaFinanciacion(modelo: ModeloMga): BloqueDocumento {
  const fuentes = modelo.programacion.fuentes.toSorted((a, b) => a.vigencia - b.vigencia);
  return tabla(
    "Fuentes de financiación",
    ["Vigencia", "Fuente", "Tipo", "Valor", "Respaldo"],
    fuentes.map((f) => [String(f.vigencia), f.entidad, NOMBRE_FUENTE[f.tipo], f.valor.valor === null ? POR_CONFIRMAR : pesos(f.valor.valor), fuenteDato(f.valor)]),
  );
}

/** El flujo a precios cuenta, los indicadores de decisión y la sensibilidad, como los calcula el código. */
function tablasEvaluacion(e: EvaluacionCalculada): BloqueDocumento[] {
  const cb = e.metodo === "costo_beneficio";
  const i = e.indicadores;
  const decimal = (n: number) => n.toLocaleString("es-CO", { maximumFractionDigits: 2 });
  const haySaldo = e.flujo.some((f) => f.salvamento > 0);
  const flujo = tabla(
    "Flujo económico a precios cuenta",
    ["Año", "Inversión", "Operación y mantenimiento", ...(cb ? ["Beneficios"] : []), ...(haySaldo ? ["Salvamento"] : []), "Flujo neto"],
    e.flujo.map((f) => [f.anio === null ? `Año ${f.periodo}` : String(f.anio), pesos(f.inversion), pesos(f.operacion), ...(cb ? [pesos(f.beneficios)] : []), ...(haySaldo ? [pesos(f.salvamento)] : []), pesos(f.neto)]),
  );
  const indicadores = tabla("Indicadores de decisión", ["Indicador", "Valor"], [
    ["Valor presente de los costos", pesos(i.vpc)],
    ...(cb
      ? [
          ["Valor presente de los beneficios", pesos(i.vpb!)],
          ...(i.vps > 0 ? [["Valor presente del salvamento", pesos(i.vps)]] : []),
          ["Valor presente neto", pesos(i.vpn!)],
          ["Tasa interna de retorno", i.tir === null ? "No aplica con este flujo" : porcentaje(i.tir)],
          ["Relación beneficio costo", i.rbc === null ? "No aplica" : decimal(i.rbc)],
        ]
      : []),
    ["Costo anual equivalente", pesos(i.cae)],
    ...(i.costoPorBeneficiario === null ? [] : [["Costo por beneficiario", pesos(i.costoPorBeneficiario)]]),
    ["Tasa social de descuento", porcentaje(e.parametros.tasaDescuento)],
    ["Razón precio cuenta", e.parametros.rpcEstandar === null ? "Por concepto" : decimal(e.parametros.rpcEstandar)],
  ]);
  const sensibilidad = tabla(
    "Análisis de sensibilidad",
    ["Escenario", cb ? "Valor presente neto" : "Valor presente de los costos", ...(cb ? ["Relación beneficio costo"] : [])],
    e.sensibilidad.map((s) => [s.nombre, cb ? pesos(s.vpn!) : pesos(s.vpc), ...(cb ? [s.rbc === null ? "No aplica" : decimal(s.rbc)] : [])]),
  );
  return [flujo, indicadores, sensibilidad, { tipo: "parrafo", texto: `Parámetros: ${e.parametros.nombre}. Fuente: ${e.parametros.fuente}.` }];
}

/* -------------------------------------------------------------------------- */
/*                                   Árboles                                  */
/* -------------------------------------------------------------------------- */

function ramas(nodos: readonly NodoArbolMga[]): RamaArbol[] {
  return nodos
    .filter((n) => n.padreId === null)
    .map((d) => ({ texto: d.texto, hijos: nodos.filter((n) => n.padreId === d.id).map((h) => h.texto) }));
}

/** El árbol de problemas del modelo, o null si le falta el centro, las causas o los efectos. */
export function arbolProblemasDelModelo(modelo: ModeloMga): ArbolDocumento | null {
  const { problema, causas, efectos } = modelo.identificacion;
  const arbol = { centro: problema.enunciado.trim(), causas: ramas(causas), efectos: ramas(efectos) };
  return arbol.centro && arbol.causas.length > 0 && arbol.efectos.length > 0 ? arbol : null;
}

/**
 * El árbol de objetivos con el objetivo general y los objetivos específicos
 * del modelo como centro y medios directos. Los fines y los medios indirectos
 * son los del formulador (`previo`): los indirectos siguen a su objetivo
 * (`indirectosPorObjetivo`). Sin fines no hay árbol que dibujar: queda el previo.
 */
export function arbolObjetivosDelModelo(modelo: ModeloMga, previo: ArbolDocumento | null): ArbolDocumento | null {
  const centro = modelo.identificacion.objetivoGeneral.trim();
  const objetivos = modelo.identificacion.objetivosEspecificos;
  if (!centro || objetivos.length === 0 || !previo || previo.efectos.length === 0) return previo;
  const { porObjetivo } = indirectosPorObjetivo(objetivos.map((o) => o.texto), previo);
  return { centro, efectos: previo.efectos, causas: objetivos.map((o, i) => ({ texto: o.texto, hijos: porObjetivo[i] })) };
}

/* -------------------------------------------------------------------------- */
/*                                  Resolver                                  */
/* -------------------------------------------------------------------------- */

function resolverBloques(bloques: BloqueDocumento[], datos: DatosDocumento, valores: Record<Marcador, string | null>): BloqueDocumento[] {
  const marcar = (t: string) => reemplazarMarcadores(t, valores);
  return bloques.flatMap((b): BloqueDocumento[] => {
    switch (b.tipo) {
      case "vista":
        return tablasVista(b.cual, datos);
      case "parrafo":
        return [{ ...b, texto: marcar(b.texto) }];
      case "lista":
        return [{ ...b, items: b.items.map(marcar) }];
      case "tabla":
        return [{ ...b, titulo: marcar(b.titulo), filas: b.filas.map((f) => f.map(marcar)), fuente: marcar(b.fuente) }];
      case "arbol":
        return [b];
    }
  });
}

/**
 * El documento como se lee y se compila: con las vistas convertidas en
 * tablas, los marcadores en cifras, los árboles del modelo y la duración del
 * cronograma. Sin datos, quedan las tablas guardadas y los marcadores por
 * confirmar. Es el que ven el PDF, la fuente LaTeX y el validador.
 */
export function documentoConDatos(documento: DocumentoTecnico, datos: DatosDocumento | null): DocumentoTecnico {
  const d = datos ?? SIN_DATOS;
  const valores = valoresMarcadores(d);
  const capitulos = documento.capitulos.map(
    (c): CapituloDocumento => ({
      ...c,
      bloques: resolverBloques(c.bloques, d, valores),
      apartados: c.apartados.map((a): ApartadoDocumento => ({ ...a, titulo: reemplazarMarcadores(a.titulo, valores), bloques: resolverBloques(a.bloques, d, valores) })),
    }),
  );
  return {
    ...documento,
    capitulos,
    duracionMeses: duracionDelCronograma(d.cronograma) ?? documento.duracionMeses,
    arbolProblemas: (d.modelo && arbolProblemasDelModelo(d.modelo)) ?? documento.arbolProblemas,
    arbolObjetivos: d.modelo ? arbolObjetivosDelModelo(d.modelo, documento.arbolObjetivos) : documento.arbolObjetivos,
    vacios: documento.vacios.map((v) => reemplazarMarcadores(v, valores)),
  };
}

/* -------------------------------------------------------------------------- */
/*                         Al guardar lo que redactó                          */
/* -------------------------------------------------------------------------- */

const sinTablas = (bloques: BloqueDocumento[]) => bloques.filter((b) => b.tipo !== "tabla");

/**
 * Quita las tablas que escribió el formulador en el capítulo y pone las
 * vistas: después del texto del apartado que nombra la vista o, si no hay,
 * después del texto del capítulo, antes de sus apartados.
 */
function ponerVistas(capitulo: SalidaGrupo["capitulos"][number], vistas: VistaDocumento[]): SalidaGrupo["capitulos"][number] {
  const bloques = (cuales: VistaDocumento[]): BloqueDocumento[] => cuales.map((cual) => ({ tipo: "vista", cual }));
  const enApartado = new Map<number, VistaDocumento[]>();
  const enCapitulo: VistaDocumento[] = [];
  for (const v of vistas) {
    const patron = VISTAS[v].apartado;
    const i = patron ? capitulo.apartados.findIndex((a) => patron.test(a.titulo)) : -1;
    if (i === -1) enCapitulo.push(v);
    else enApartado.set(i, [...(enApartado.get(i) ?? []), v]);
  }
  return {
    ...capitulo,
    bloques: [...sinTablas(capitulo.bloques), ...bloques(enCapitulo)],
    apartados: capitulo.apartados.map((a, i) => ({ ...a, bloques: [...sinTablas(a.bloques), ...bloques(enApartado.get(i) ?? [])] })),
  };
}

/** Cuántos ítems se nombran en el vacío: el resto lo ve el equipo en la tabla del paso. */
const MAX_NOMBRADOS = 5;

const nombrados = (conceptos: string[]) =>
  conceptos.length <= MAX_NOMBRADOS
    ? conceptos.join(", ")
    : `${conceptos.slice(0, MAX_NOMBRADOS).join(", ")} y ${plural(conceptos.length - MAX_NOMBRADOS, "otro", "otros")}`;

/**
 * Lo que redactó un grupo, con las vistas que los datos pueden llenar en vez
 * de las tablas del formulador, la duración del cronograma en el
 * planteamiento y un vacío por los ítems del presupuesto sin precio o sin
 * cantidad. Sin datos para una vista, su capítulo queda como lo escribió el formulador.
 */
export function conVistas(salida: SalidaGrupo, datos: DatosDocumento): SalidaGrupo {
  const disponibles = vistasDisponibles(datos);
  let resultado: SalidaGrupo = {
    ...salida,
    capitulos: salida.capitulos.map((c) => {
      const vistas = disponibles.filter((v) => VISTAS[v].capitulo === c.id);
      return vistas.length > 0 ? ponerVistas(c, vistas) : c;
    }),
  };

  const meses = duracionDelCronograma(datos.cronograma);
  if (meses !== null && "duracionMeses" in resultado) resultado = { ...resultado, duracionMeses: meses };

  if (datos.presupuesto && resultado.capitulos.some((c) => c.id === "presupuesto")) {
    const incompletas = partidasIncompletas(datos.presupuesto);
    if (incompletas.length > 0) {
      resultado = {
        ...resultado,
        vacios: [
          ...resultado.vacios,
          `Precio o cantidad de ${plural(incompletas.length, "ítem", "ítems")} del presupuesto (${nombrados(incompletas.map((p) => p.concepto))}). Se completan en el paso de presupuesto de Estructuración.`,
        ],
      };
    }
  }
  return resultado;
}
