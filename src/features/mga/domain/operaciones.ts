import type {
  ActividadMga,
  DesgloseInsumos,
  AlternativaMga,
  BeneficioMga,
  Dato,
  EscalaRiesgo,
  EvaluacionMga,
  FactorLocalizacion,
  FocalizacionMga,
  FuenteFinanciacionMga,
  IndicadorMga,
  IndicadorSeguimientoMga,
  InstrumentoAlineacion,
  ModeloMga,
  NecesidadMga,
  NodoArbolMga,
  ParticipanteMga,
  ProductoMga,
  Respaldo,
  RiesgoMga,
  TipoRiesgo,
} from "@/db/schema/modelos-mga";
import { enColombia } from "./localizacion";
import { contribucionDe, type Papel } from "./participantes";
import { revisarReferencias } from "./referencias";

/**
 * Los cambios que se le hacen al modelo a mano o desde un hilo: Hugo y el
 * panel usan las mismas operaciones, se aplican en orden sobre una copia y el
 * resultado pasa por `revisarReferencias` (y por el esquema, en `operarModelo`)
 * antes de quedar.
 * Si una falla no cambia nada. Los ids de lo nuevo los pone el código.
 */

/** Una cifra del modelo, por dónde está. */
export type RutaDato =
  | { dato: "magnitud" }
  | { dato: "poblacion_afectada" }
  | { dato: "poblacion_objetivo" }
  | { dato: "beneficiarios"; id: string }
  | { dato: "meta"; id: string }
  /** El costo de una alternativa que no se eligió: el de la seleccionada sale del presupuesto. */
  | { dato: "costo_alternativa"; id: string }
  | { dato: "costo_operacion" }
  | { dato: "oferta" | "demanda"; id: string; anio: number }
  | { dato: "beneficio_cantidad" | "beneficio_valor"; id: string; anio: number }
  /** Lo que aporta una fuente de financiación en su vigencia. */
  | { dato: "fuente"; id: string }
  /** Los beneficiarios de una categoría de focalización. */
  | { dato: "focalizacion"; id: string }
  /** Cuántas personas de la población objetivo son de una característica. */
  | { dato: "caracteristica"; id: string }
  /** La meta de un indicador del objetivo general o de gestión. */
  | { dato: "meta_seguimiento"; id: string };

/** Las cifras clave: las que exige el control de radicación. Las de la preparación las revisa la coherencia. */
const RUTAS_CLAVE = new Set<RutaDato["dato"]>(["magnitud", "poblacion_afectada", "poblacion_objetivo", "beneficiarios", "meta"]);
export const esCifraClave = (ruta: RutaDato) => RUTAS_CLAVE.has(ruta.dato);

export type ValorMagnitud = { cantidad: number; unidad: string; anio: number };

type Etapa = ActividadMga["etapa"];
type Coordenadas = { latitud: number; longitud: number };

export type OperacionModelo =
  | { op: "texto"; campo: "problema" | "objetivoGeneral" | "poblacion" | "analisisTecnico"; texto: string }
  | { op: "agregarNodo"; arbol: "causas" | "efectos"; texto: string; padreId: string | null }
  | { op: "cambiarNodo"; id: string; texto?: string; padreId?: string | null }
  | { op: "agregarObjetivo"; texto: string; causaIds: string[] }
  | { op: "cambiarObjetivo"; id: string; texto?: string; causaIds?: string[] }
  | { op: "agregarSitio"; nombre: string; municipio: string; codigoOficial: string | null; coordenadas?: Coordenadas | null }
  | { op: "cambiarSitio"; id: string; nombre?: string; municipio?: string; codigoOficial?: string | null; coordenadas?: Coordenadas | null }
  /** Con `papel`, el código escribe el texto fijo de esa entidad y `contribucion` trae solo lo propio del proyecto. */
  | ({ op: "agregarParticipante"; papel?: Papel | null } & Omit<ParticipanteMga, "id">)
  | ({ op: "cambiarParticipante"; id: string; papel?: Papel | null } & Partial<Omit<ParticipanteMga, "id">>)
  | { op: "agregarCaracteristica"; categoria: string }
  | { op: "cambiarCaracteristica"; id: string; categoria: string }
  | { op: "agregarSeguimiento"; mide: "objetivo" | "gestion"; nombre: string; codigoDnp: string | null; unidad: string | null; verificacion: string }
  | { op: "cambiarSeguimiento"; id: string; nombre?: string; codigoDnp?: string | null; unidad?: string | null; verificacion?: string }
  /** Los factores de localización: reemplaza los que había. */
  | { op: "localizacion"; factores: FactorLocalizacion[] }
  | {
      op: "agregarProducto";
      nombre: string;
      objetivoId: string | null;
      codigoDnp: string | null;
      unidad: string | null;
      sitioIds: string[];
      componenteId: string | null;
    }
  | {
      op: "cambiarProducto";
      id: string;
      nombre?: string;
      objetivoId?: string | null;
      codigoDnp?: string | null;
      unidad?: string | null;
      sitioIds?: string[];
      componenteId?: string | null;
      principal?: boolean;
    }
  | { op: "agregarIndicador"; productoId: string; nombre: string; codigoDnp: string | null; unidad: string | null }
  | { op: "cambiarIndicador"; id: string; nombre?: string; codigoDnp?: string | null; unidad?: string | null }
  | { op: "agregarActividad"; productoId: string; nombre: string; etapa: Etapa }
  | { op: "cambiarActividad"; id: string; nombre?: string; etapa?: Etapa; productoId?: string; partidaIds?: string[] }
  | { op: "agregarAlineacion"; instrumento: InstrumentoAlineacion; programa: string; meta: string | null }
  | { op: "cambiarAlineacion"; id: string; instrumento?: InstrumentoAlineacion; programa?: string; meta?: string | null }
  | {
      op: "agregarRiesgo";
      nivel: RiesgoMga["nivel"];
      refId: string | null;
      tipo: TipoRiesgo;
      descripcion: string;
      probabilidad: EscalaRiesgo;
      impacto: EscalaRiesgo;
      efectos: string;
      mitigacion: string;
      supuesto?: string;
    }
  | {
      op: "cambiarRiesgo";
      id: string;
      nivel?: RiesgoMga["nivel"];
      refId?: string | null;
      tipo?: TipoRiesgo;
      descripcion?: string;
      probabilidad?: EscalaRiesgo;
      impacto?: EscalaRiesgo;
      efectos?: string;
      mitigacion?: string;
      supuesto?: string;
    }
  | { op: "agregarAlternativa"; nombre: string; descripcion: string; motivo: string; seleccionada: boolean }
  | { op: "cambiarAlternativa"; id: string; nombre?: string; descripcion?: string; motivo?: string; seleccionada?: boolean }
  | { op: "agregarNecesidad"; bien: string; unidad: string; anios: number[] }
  | { op: "cambiarNecesidad"; id: string; bien?: string; unidad?: string; anios?: number[] }
  | { op: "operacion"; responsable?: string; descripcion?: string }
  | { op: "agregarBeneficio"; tipo: BeneficioMga["tipo"]; descripcion: string; unidad: string; anios: number[] }
  | { op: "cambiarBeneficio"; id: string; tipo?: BeneficioMga["tipo"]; descripcion?: string; unidad?: string; anios?: number[] }
  | { op: "clasificarRpc"; clave: string; fila: number | null }
  /** El valor unitario de un ítem por insumo, con el documento de donde sale. Lo pide Hugo con `desglosarInsumo`. */
  | ({ op: "desglosarInsumo" } & DesgloseInsumos)
  | { op: "evaluacion"; metodo?: EvaluacionMga["metodo"]; anioInicio?: number | null; horizonteAnios?: number | null; parametros?: string | null }
  /** La meta de un indicador en una vigencia. `meta` null la quita. */
  | { op: "metaVigencia"; indicadorId: string; vigencia: number; meta: number | null }
  | { op: "agregarFuente"; tipo: FuenteFinanciacionMga["tipo"]; entidad: string; vigencia: number }
  | { op: "cambiarFuente"; id: string; tipo?: FuenteFinanciacionMga["tipo"]; entidad?: string; vigencia?: number }
  | { op: "agregarFocalizacion"; categoria: string }
  | { op: "cambiarFocalizacion"; id: string; categoria: string }
  | { op: "quitar"; id: string }
  | { op: "fijarDato"; ruta: RutaDato; valor: number | ValorMagnitud | null; respaldo: Respaldo };

/** El id con que se quita la operación y el mantenimiento, que es uno solo y no lleva id propio. */
export const ID_OPERACION = "operacion";

/** Quién hace el cambio y cuándo. `autor` null: Hugo o el armado. */
export type AutoriaCambio = { autor: string | null; ahora: Date; nuevoId: () => string };

export type ResultadoOperaciones =
  | {
      modelo: ModeloMga;
      /** Lo que cambió, en una frase por operación, para el hilo y el historial. */
      cambios: string[];
      /** Los ids de lo que se agregó, en el orden de las operaciones que agregan. */
      nuevos: string[];
    }
  | { error: string };

const corto = (texto: string) => (texto.length > 70 ? `${texto.slice(0, 67)}...` : texto);
const comillas = (texto: string) => `«${corto(texto)}»`;
const limpio = (texto: string) => texto.replace(/\s+/g, " ").trim();
const opcional = (texto: string | null | undefined) => (texto === undefined ? undefined : texto === null ? null : limpio(texto) || null);

/** Lo que se puede encontrar por id en el modelo, con dónde está. */
type Elemento =
  | { tipo: "causa" | "efecto"; nodo: NodoArbolMga }
  | { tipo: "objetivo"; objetivo: ModeloMga["identificacion"]["objetivosEspecificos"][number] }
  | { tipo: "sitio"; sitio: ModeloMga["sitios"][number] }
  | { tipo: "producto"; producto: ProductoMga }
  | { tipo: "indicador"; indicador: IndicadorMga; producto: ProductoMga }
  | { tipo: "actividad"; actividad: ActividadMga; producto: ProductoMga }
  | { tipo: "alineacion"; alineacion: ModeloMga["identificacion"]["alineacion"][number] }
  | { tipo: "riesgo"; riesgo: RiesgoMga }
  | { tipo: "alternativa"; alternativa: AlternativaMga }
  | { tipo: "necesidad"; necesidad: NecesidadMga }
  | { tipo: "beneficio"; beneficio: BeneficioMga }
  | { tipo: "fuente"; fuente: FuenteFinanciacionMga }
  | { tipo: "focalizacion"; focalizacion: FocalizacionMga }
  | { tipo: "participante"; participante: ParticipanteMga }
  | { tipo: "caracteristica"; caracteristica: ModeloMga["identificacion"]["poblacion"]["caracteristicas"][number] }
  | { tipo: "seguimiento"; indicador: IndicadorSeguimientoMga };

/** Los indicadores del objetivo general y los de gestión. */
const indicadoresSeguimiento = (modelo: ModeloMga) => [...(modelo.identificacion.indicadoresObjetivo ?? []), ...(modelo.programacion.indicadoresGestion ?? [])];

function buscar(modelo: ModeloMga, id: string): Elemento | null {
  const { identificacion: ident, sitios, preparacion } = modelo;
  const causa = ident.causas.find((c) => c.id === id);
  if (causa) return { tipo: "causa", nodo: causa };
  const efecto = ident.efectos.find((e) => e.id === id);
  if (efecto) return { tipo: "efecto", nodo: efecto };
  const objetivo = ident.objetivosEspecificos.find((o) => o.id === id);
  if (objetivo) return { tipo: "objetivo", objetivo };
  const sitio = sitios.find((s) => s.id === id);
  if (sitio) return { tipo: "sitio", sitio };
  const alineacion = ident.alineacion.find((a) => a.id === id);
  if (alineacion) return { tipo: "alineacion", alineacion };
  for (const producto of preparacion.productos) {
    if (producto.id === id) return { tipo: "producto", producto };
    const indicador = producto.indicadores.find((i) => i.id === id);
    if (indicador) return { tipo: "indicador", indicador, producto };
    const actividad = producto.actividades.find((a) => a.id === id);
    if (actividad) return { tipo: "actividad", actividad, producto };
  }
  const riesgo = preparacion.riesgos.find((r) => r.id === id);
  if (riesgo) return { tipo: "riesgo", riesgo };
  const alternativa = preparacion.alternativas.find((a) => a.id === id);
  if (alternativa) return { tipo: "alternativa", alternativa };
  const necesidad = preparacion.necesidades.find((n) => n.id === id);
  if (necesidad) return { tipo: "necesidad", necesidad };
  const beneficio = preparacion.beneficios.find((b) => b.id === id);
  if (beneficio) return { tipo: "beneficio", beneficio };
  const fuente = modelo.programacion.fuentes.find((f) => f.id === id);
  if (fuente) return { tipo: "fuente", fuente };
  const focalizacion = modelo.programacion.focalizacion.find((f) => f.id === id);
  if (focalizacion) return { tipo: "focalizacion", focalizacion };
  const participante = ident.participantes.find((p) => p.id === id);
  if (participante) return { tipo: "participante", participante };
  const caracteristica = ident.poblacion.caracteristicas.find((c) => c.id === id);
  if (caracteristica) return { tipo: "caracteristica", caracteristica };
  const seguimiento = indicadoresSeguimiento(modelo).find((i) => i.id === id);
  if (seguimiento) return { tipo: "seguimiento", indicador: seguimiento };
  return null;
}

/** Qué es el elemento con ese id. Null si no está en el modelo. */
export const tipoDeElemento = (modelo: ModeloMga, id: string): Elemento["tipo"] | null => buscar(modelo, id)?.tipo ?? null;

const NOMBRE_ELEMENTO: Record<Elemento["tipo"], string> = {
  causa: "la causa",
  efecto: "el efecto",
  objetivo: "el objetivo",
  sitio: "el sitio",
  producto: "el producto",
  indicador: "el indicador",
  actividad: "la actividad",
  alineacion: "la alineación",
  riesgo: "el riesgo",
  alternativa: "la alternativa",
  necesidad: "la necesidad",
  beneficio: "el beneficio",
  fuente: "la fuente",
  focalizacion: "la categoría de focalización",
  participante: "el participante",
  caracteristica: "la característica de la población",
  seguimiento: "el indicador",
};

function textoDe(e: Elemento): string {
  switch (e.tipo) {
    case "causa":
    case "efecto":
      return e.nodo.texto;
    case "objetivo":
      return e.objetivo.texto;
    case "sitio":
      return e.sitio.nombre;
    case "producto":
      return e.producto.nombre;
    case "indicador":
      return e.indicador.nombre;
    case "actividad":
      return e.actividad.nombre;
    case "alineacion":
      return e.alineacion.programa;
    case "riesgo":
      return e.riesgo.descripcion;
    case "alternativa":
      return e.alternativa.nombre;
    case "necesidad":
      return e.necesidad.bien;
    case "beneficio":
      return e.beneficio.descripcion;
    case "fuente":
      return `${e.fuente.entidad} en ${e.fuente.vigencia}`;
    case "focalizacion":
      return e.focalizacion.categoria;
    case "participante":
      return e.participante.entidad;
    case "caracteristica":
      return e.caracteristica.categoria;
    case "seguimiento":
      return e.indicador.nombre;
  }
}

/** Cómo se nombra una cifra del modelo para el equipo. Null si la ruta no lleva a nada. */
export function nombreDato(modelo: ModeloMga, ruta: RutaDato): string | null {
  switch (ruta.dato) {
    case "magnitud":
      return "la magnitud del problema";
    case "poblacion_afectada":
      return "la población afectada";
    case "poblacion_objetivo":
      return "la población objetivo";
    case "beneficiarios": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "sitio" ? `los beneficiarios de ${e.sitio.nombre}` : null;
    }
    case "meta": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "indicador" ? `la meta de ${comillas(e.indicador.nombre)}` : null;
    }
    case "costo_alternativa": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "alternativa" ? `el costo de la alternativa ${comillas(e.alternativa.nombre)}` : null;
    }
    case "costo_operacion":
      return modelo.preparacion.operacion ? "el costo anual de operación y mantenimiento" : null;
    case "oferta":
    case "demanda": {
      const e = buscar(modelo, ruta.id);
      if (e?.tipo !== "necesidad" || !e.necesidad.serie.some((s) => s.anio === ruta.anio)) return null;
      return `la ${ruta.dato} de ${comillas(e.necesidad.bien)} en ${ruta.anio}`;
    }
    case "beneficio_cantidad":
    case "beneficio_valor": {
      const e = buscar(modelo, ruta.id);
      if (e?.tipo !== "beneficio" || !e.beneficio.serie.some((s) => s.anio === ruta.anio)) return null;
      return `${ruta.dato === "beneficio_cantidad" ? "la cantidad" : "el valor unitario"} de ${comillas(e.beneficio.descripcion)} en ${ruta.anio}`;
    }
    case "fuente": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "fuente" ? `el aporte de ${comillas(e.fuente.entidad)} en ${e.fuente.vigencia}` : null;
    }
    case "focalizacion": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "focalizacion" ? `los beneficiarios de la focalización ${comillas(e.focalizacion.categoria)}` : null;
    }
    case "caracteristica": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "caracteristica" ? `las personas de ${comillas(e.caracteristica.categoria)}` : null;
    }
    case "meta_seguimiento": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "seguimiento" ? `la meta de ${comillas(e.indicador.nombre)}` : null;
    }
  }
}

/** La cifra del modelo en esa ruta, o null si la ruta no lleva a nada. */
export function datoEn(modelo: ModeloMga, ruta: RutaDato): Dato<number> | Dato<ValorMagnitud> | null {
  switch (ruta.dato) {
    case "magnitud":
      return modelo.identificacion.problema.magnitud;
    case "poblacion_afectada":
      return modelo.identificacion.poblacion.afectada;
    case "poblacion_objetivo":
      return modelo.identificacion.poblacion.objetivo;
    case "beneficiarios": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "sitio" ? e.sitio.beneficiarios : null;
    }
    case "meta": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "indicador" ? e.indicador.meta : null;
    }
    case "costo_alternativa": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "alternativa" ? e.alternativa.costoInversion : null;
    }
    case "costo_operacion":
      return modelo.preparacion.operacion?.costoAnual ?? null;
    case "oferta":
    case "demanda": {
      const e = buscar(modelo, ruta.id);
      const anio = e?.tipo === "necesidad" ? e.necesidad.serie.find((s) => s.anio === ruta.anio) : undefined;
      return anio ? anio[ruta.dato] : null;
    }
    case "beneficio_cantidad":
    case "beneficio_valor": {
      const e = buscar(modelo, ruta.id);
      const anio = e?.tipo === "beneficio" ? e.beneficio.serie.find((s) => s.anio === ruta.anio) : undefined;
      if (!anio) return null;
      return ruta.dato === "beneficio_cantidad" ? anio.cantidad : anio.valorUnitario;
    }
    case "fuente": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "fuente" ? e.fuente.valor : null;
    }
    case "focalizacion": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "focalizacion" ? e.focalizacion.beneficiarios : null;
    }
    case "caracteristica": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "caracteristica" ? e.caracteristica.valor : null;
    }
    case "meta_seguimiento": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "seguimiento" ? e.indicador.meta : null;
    }
  }
}

export type CifraDelModelo = { ruta: RutaDato; nombre: string; dato: Dato<number> | Dato<ValorMagnitud>; clave: boolean };

/**
 * Todas las cifras del modelo con su ruta y su nombre, en el orden del panel.
 * `clave`: las que exige el control de radicación (magnitud, población,
 * beneficiarios y metas). Las de la preparación y la programación vienen después. El costo de la
 * alternativa seleccionada no está: sale del presupuesto.
 */
export function datosDelModelo(modelo: ModeloMga): CifraDelModelo[] {
  const { preparacion } = modelo;
  const rutas: RutaDato[] = [
    { dato: "magnitud" },
    { dato: "poblacion_afectada" },
    { dato: "poblacion_objetivo" },
    ...modelo.sitios.map((s): RutaDato => ({ dato: "beneficiarios", id: s.id })),
    ...preparacion.productos.flatMap((p) => p.indicadores.map((i): RutaDato => ({ dato: "meta", id: i.id }))),
    ...preparacion.necesidades.flatMap((n) =>
      n.serie.flatMap((s): RutaDato[] => [
        { dato: "oferta", id: n.id, anio: s.anio },
        { dato: "demanda", id: n.id, anio: s.anio },
      ]),
    ),
    ...preparacion.alternativas.filter((a) => !a.seleccionada).map((a): RutaDato => ({ dato: "costo_alternativa", id: a.id })),
    ...(preparacion.operacion ? [{ dato: "costo_operacion" } as const] : []),
    ...preparacion.beneficios.flatMap((b) =>
      b.serie.flatMap((s): RutaDato[] => [
        { dato: "beneficio_cantidad", id: b.id, anio: s.anio },
        { dato: "beneficio_valor", id: b.id, anio: s.anio },
      ]),
    ),
    ...modelo.programacion.fuentes.map((f): RutaDato => ({ dato: "fuente", id: f.id })),
    ...modelo.programacion.focalizacion.map((f): RutaDato => ({ dato: "focalizacion", id: f.id })),
    ...modelo.identificacion.poblacion.caracteristicas.map((c): RutaDato => ({ dato: "caracteristica", id: c.id })),
    ...indicadoresSeguimiento(modelo).map((i): RutaDato => ({ dato: "meta_seguimiento", id: i.id })),
  ];
  return rutas.map((ruta) => ({ ruta, nombre: nombreDato(modelo, ruta)!, dato: datoEn(modelo, ruta)!, clave: esCifraClave(ruta) }));
}

/** Los años de una serie: enteros, sin repetir y en orden. */
function aniosValidos(anios: readonly number[]): number[] | { error: string } {
  const unicos = [...new Set(anios)].sort((a, b) => a - b);
  if (unicos.some((a) => !Number.isInteger(a) || a < 1990 || a > 2100)) return { error: "Los años van de 1990 a 2100." };
  if (unicos.length > 30) return { error: "Una serie lleva a lo sumo 30 años." };
  return unicos;
}

/** La serie con los años pedidos: los que siguen conservan sus cifras y los nuevos quedan vacíos. */
function conAnios<T extends { anio: number }>(serie: T[], anios: number[], vacio: (anio: number) => T): T[] {
  return anios.map((anio) => serie.find((s) => s.anio === anio) ?? vacio(anio));
}

/** Los métodos de evaluación de la MGA, dichos para el equipo. */
export const NOMBRE_METODO: Record<NonNullable<EvaluacionMga["metodo"]>, string> = {
  costo_beneficio: "costo-beneficio",
  costo_eficiencia: "costo-eficiencia",
};

const NIVEL_RIESGO: Record<RiesgoMga["nivel"], string> = { proposito: "del objetivo general", componente: "de un producto", actividad: "de una actividad" };

/** Que el riesgo apunte a lo que dice su nivel: nada para el propósito, un producto o una actividad. */
function revisarNivelRiesgo(modelo: ModeloMga, nivel: RiesgoMga["nivel"], refId: string | null): string | null {
  if (nivel === "proposito") return refId === null ? null : "Un riesgo del objetivo general no apunta a ningún elemento: refId va null.";
  const e = refId ? buscar(modelo, refId) : null;
  const esperado = nivel === "componente" ? "producto" : "actividad";
  if (e?.tipo !== esperado) return `Un riesgo ${NIVEL_RIESGO[nivel]} lleva en refId el id de ${esperado === "producto" ? "un producto" : "una actividad"} del modelo.`;
  return null;
}

/**
 * Que un código de indicador de gestión tenga la forma de su catálogo (9900G054,
 * 2200G0010). Ese catálogo no está en la base para saber si existe, pero sí se
 * descarta el de otro: Hugo tomó de la biblioteca el de una actividad.
 */
function revisarCodigoGestion(codigo: string | null | undefined): string | null {
  if (!codigo?.trim() || /^\d{4}G\d{3,4}$/.test(codigo.trim())) return null;
  return `El código ${codigo.trim()} no es de un indicador de gestión: son como 9900G054. Si no lo conoces, déjalo vacío.`;
}

/** Que las coordenadas sean de Colombia: en las MGA radicadas aparecen sin el signo o con la coma corrida. */
function revisarCoordenadas(c: Coordenadas | null | undefined): string | null {
  if (!c || enColombia(c.latitud, c.longitud)) return null;
  return `Las coordenadas ${c.latitud}, ${c.longitud} no son de Colombia. Van en grados decimales, primero la latitud y con la longitud negativa.`;
}

/** El valor de una cifra dicho para el equipo. */
export function valorTexto(valor: number | ValorMagnitud | null): string {
  if (valor === null) return "vacío";
  if (typeof valor === "number") return valor.toLocaleString("es-CO");
  return `${valor.cantidad.toLocaleString("es-CO")} ${valor.unidad} en ${valor.anio}`;
}

const RESPALDO_TEXTO: Record<Respaldo["tipo"], string> = {
  con_fuente: "con fuente",
  confirmado: "confirmado",
  sin_respaldo: "sin respaldo",
};

/**
 * Aplica las operaciones en orden sobre una copia del modelo. Devuelve el
 * modelo nuevo con lo que cambió, o el error de la primera que no se pudo
 * aplicar o de la validación final: entonces no cambia nada.
 */
export function aplicarOperacionesModelo(original: ModeloMga, operaciones: readonly OperacionModelo[], autoria: AutoriaCambio): ResultadoOperaciones {
  const modelo = structuredClone(original);
  const cambios: string[] = [];
  const nuevos: string[] = [];
  const en = autoria.ahora.toISOString();

  for (const [n, op] of operaciones.entries()) {
    const resultado = aplicar(modelo, op, autoria, en);
    if ("error" in resultado) return { error: operaciones.length > 1 ? `Operación ${n + 1}: ${resultado.error} No se cambió nada.` : resultado.error };
    cambios.push(resultado.cambio);
    if (resultado.nuevo) nuevos.push(resultado.nuevo);
  }

  const problemas = revisarReferencias(modelo);
  if (problemas.length > 0) return { error: `${problemas.join(" ")} No se cambió nada.` };
  return { modelo, cambios, nuevos };
}

type Paso = { cambio: string; nuevo?: string } | { error: string };

function aplicar(modelo: ModeloMga, op: OperacionModelo, { autor, nuevoId }: AutoriaCambio, en: string): Paso {
  const ident = modelo.identificacion;
  const vacioDato = (): Dato<number> => ({ valor: null, respaldo: { tipo: "sin_respaldo", nota: null }, actualizadoPor: autor, actualizadoEn: en });
  const noEsta = (id: string, que: string) => ({ error: `No hay ${que} con el id ${id}. Usa los ids del modelo tal como vienen.` });
  const vacio = (que: string) => ({ error: `${que} no puede quedar vacío.` });

  switch (op.op) {
    case "texto": {
      const texto = limpio(op.texto);
      if (op.campo === "problema") {
        if (!texto) return vacio("El problema central");
        ident.problema.enunciado = texto;
        return { cambio: `cambió el problema central a ${comillas(texto)}` };
      }
      if (op.campo === "objetivoGeneral") {
        if (!texto) return vacio("El objetivo general");
        ident.objetivoGeneral = texto;
        return { cambio: `cambió el objetivo general a ${comillas(texto)}` };
      }
      if (op.campo === "analisisTecnico") {
        modelo.preparacion.analisisTecnico = texto;
        return { cambio: texto ? "cambió el análisis técnico de la alternativa" : "quitó el análisis técnico de la alternativa" };
      }
      ident.poblacion.descripcion = texto;
      return { cambio: "cambió la descripción de la población" };
    }

    case "agregarNodo": {
      const texto = limpio(op.texto);
      if (!texto) return vacio("El texto");
      const nodos = ident[op.arbol];
      if (op.padreId !== null && !nodos.some((n) => n.id === op.padreId && n.padreId === null)) {
        return { error: `${op.arbol === "causas" ? "La causa" : "El efecto"} indirecto cuelga de uno directo: ${op.padreId} no es uno directo del mismo árbol.` };
      }
      const id = nuevoId();
      nodos.push({ id, texto, padreId: op.padreId });
      const que = op.arbol === "causas" ? "causa" : "efecto";
      return { cambio: `agregó ${op.padreId ? `${que === "causa" ? "una causa indirecta" : "un efecto indirecto"}` : `${que === "causa" ? "una causa directa" : "un efecto directo"}`}: ${comillas(texto)}`, nuevo: id };
    }

    case "cambiarNodo": {
      const e = buscar(modelo, op.id);
      if (!e || (e.tipo !== "causa" && e.tipo !== "efecto")) return noEsta(op.id, "una causa ni un efecto");
      if (op.texto !== undefined) {
        const texto = limpio(op.texto);
        if (!texto) return vacio("El texto");
        e.nodo.texto = texto;
      }
      if (op.padreId !== undefined) {
        if (op.padreId === e.nodo.id) return { error: "Una causa o un efecto no puede colgar de sí mismo." };
        e.nodo.padreId = op.padreId;
      }
      return { cambio: `cambió ${NOMBRE_ELEMENTO[e.tipo]} ${comillas(e.nodo.texto)}` };
    }

    case "agregarObjetivo": {
      const texto = limpio(op.texto);
      if (!texto) return vacio("El objetivo");
      const id = nuevoId();
      ident.objetivosEspecificos.push({ id, texto, causaIds: [...new Set(op.causaIds)] });
      return { cambio: `agregó el objetivo específico ${comillas(texto)}`, nuevo: id };
    }

    case "cambiarObjetivo": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "objetivo") return noEsta(op.id, "un objetivo específico");
      if (op.texto !== undefined) {
        const texto = limpio(op.texto);
        if (!texto) return vacio("El objetivo");
        e.objetivo.texto = texto;
      }
      if (op.causaIds !== undefined) e.objetivo.causaIds = [...new Set(op.causaIds)];
      return { cambio: `cambió el objetivo ${comillas(e.objetivo.texto)}` };
    }

    case "agregarSitio": {
      const nombre = limpio(op.nombre);
      const municipio = limpio(op.municipio);
      if (!nombre || !municipio) return vacio("El nombre y el municipio del sitio");
      const problema = revisarCoordenadas(op.coordenadas);
      if (problema) return { error: problema };
      const id = nuevoId();
      modelo.sitios.push({
        id,
        nombre,
        municipio,
        codigoOficial: opcional(op.codigoOficial) ?? null,
        coordenadas: op.coordenadas ? [op.coordenadas.latitud, op.coordenadas.longitud] : null,
        beneficiarios: { valor: null, respaldo: { tipo: "sin_respaldo", nota: null }, actualizadoPor: autor, actualizadoEn: en },
      });
      return { cambio: `agregó el sitio ${comillas(nombre)} en ${municipio}`, nuevo: id };
    }

    case "cambiarSitio": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "sitio") return noEsta(op.id, "un sitio");
      if (e.sitio.afectacion && (
        (op.nombre !== undefined && limpio(op.nombre) !== e.sitio.nombre) ||
        (op.municipio !== undefined && limpio(op.municipio) !== e.sitio.municipio) ||
        (op.codigoOficial !== undefined && (opcional(op.codigoOficial) ?? null) !== e.sitio.codigoOficial) ||
        (op.coordenadas !== undefined && e.sitio.coordenadas !== null && (op.coordenadas?.latitud !== e.sitio.coordenadas[0] || op.coordenadas?.longitud !== e.sitio.coordenadas[1]))
      )) return { error: "Retira la acreditación de la afectación antes de cambiar la identidad del sitio." };
      if (op.nombre !== undefined) {
        const nombre = limpio(op.nombre);
        if (!nombre) return vacio("El nombre del sitio");
        e.sitio.nombre = nombre;
      }
      if (op.municipio !== undefined) {
        const municipio = limpio(op.municipio);
        if (!municipio) return vacio("El municipio del sitio");
        e.sitio.municipio = municipio;
      }
      if (op.codigoOficial !== undefined) e.sitio.codigoOficial = opcional(op.codigoOficial) ?? null;
      if (op.coordenadas !== undefined) {
        const problema = revisarCoordenadas(op.coordenadas);
        if (problema) return { error: problema };
        e.sitio.coordenadas = op.coordenadas ? [op.coordenadas.latitud, op.coordenadas.longitud] : null;
      }
      return { cambio: `cambió el sitio ${comillas(e.sitio.nombre)}` };
    }

    case "agregarParticipante": {
      const entidad = limpio(op.entidad);
      if (!entidad) return vacio("La entidad");
      const id = nuevoId();
      ident.participantes.push({ id, actor: limpio(op.actor), entidad, posicion: op.posicion, interes: limpio(op.interes), contribucion: contribucionDe(op.papel, limpio(op.contribucion), entidad) });
      return { cambio: `agregó el participante ${comillas(entidad)}`, nuevo: id };
    }

    case "cambiarParticipante": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "participante") return noEsta(op.id, "un participante");
      const p = e.participante;
      if (op.entidad !== undefined) {
        const entidad = limpio(op.entidad);
        if (!entidad) return vacio("La entidad");
        p.entidad = entidad;
      }
      if (op.actor !== undefined) p.actor = limpio(op.actor);
      if (op.posicion !== undefined) p.posicion = op.posicion;
      if (op.interes !== undefined) p.interes = limpio(op.interes);
      if (op.contribucion !== undefined || op.papel) p.contribucion = contribucionDe(op.papel, limpio(op.contribucion ?? ""), p.entidad);
      return { cambio: `cambió el participante ${comillas(p.entidad)}` };
    }

    case "agregarCaracteristica": {
      const categoria = limpio(op.categoria);
      if (!categoria) return vacio("La característica");
      const id = nuevoId();
      ident.poblacion.caracteristicas.push({ id, categoria, valor: vacioDato() });
      return { cambio: `agregó la característica de la población ${comillas(categoria)}`, nuevo: id };
    }

    case "cambiarCaracteristica": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "caracteristica") return noEsta(op.id, "una característica de la población");
      const categoria = limpio(op.categoria);
      if (!categoria) return vacio("La característica");
      e.caracteristica.categoria = categoria;
      return { cambio: `cambió la característica de la población a ${comillas(categoria)}` };
    }

    case "agregarSeguimiento": {
      const nombre = limpio(op.nombre);
      if (!nombre) return vacio("El nombre del indicador");
      const codigoMalo = revisarCodigoGestion(op.codigoDnp);
      if (codigoMalo) return { error: codigoMalo };
      const id = nuevoId();
      const indicador: IndicadorSeguimientoMga = {
        id,
        codigoDnp: opcional(op.codigoDnp) ?? null,
        nombre,
        unidad: opcional(op.unidad) ?? null,
        meta: vacioDato(),
        verificacion: limpio(op.verificacion),
      };
      if (op.mide === "objetivo") ident.indicadoresObjetivo = [...(ident.indicadoresObjetivo ?? []), indicador];
      else modelo.programacion.indicadoresGestion = [...(modelo.programacion.indicadoresGestion ?? []), indicador];
      return { cambio: `agregó el indicador ${op.mide === "objetivo" ? "del objetivo general" : "de gestión"} ${comillas(nombre)}`, nuevo: id };
    }

    case "cambiarSeguimiento": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "seguimiento") return noEsta(op.id, "un indicador del objetivo general ni de gestión");
      const i = e.indicador;
      if (op.nombre !== undefined) {
        const nombre = limpio(op.nombre);
        if (!nombre) return vacio("El nombre del indicador");
        i.nombre = nombre;
      }
      const codigoMalo = revisarCodigoGestion(op.codigoDnp);
      if (codigoMalo) return { error: codigoMalo };
      if (op.codigoDnp !== undefined) i.codigoDnp = opcional(op.codigoDnp) ?? null;
      if (op.unidad !== undefined) i.unidad = opcional(op.unidad) ?? null;
      if (op.verificacion !== undefined) i.verificacion = limpio(op.verificacion);
      return { cambio: `cambió el indicador ${comillas(i.nombre)}` };
    }

    case "localizacion":
      modelo.preparacion.factoresLocalizacion = [...new Set(op.factores)];
      return { cambio: op.factores.length > 0 ? "cambió los factores de localización" : "dejó la localización sin factores" };

    case "agregarProducto": {
      const nombre = limpio(op.nombre);
      if (!nombre) return vacio("El nombre del producto");
      const id = nuevoId();
      modelo.preparacion.productos.push({
        id,
        objetivoId: op.objetivoId,
        codigoDnp: opcional(op.codigoDnp) ?? null,
        nombre,
        unidad: opcional(op.unidad) ?? null,
        sitioIds: [...new Set(op.sitioIds)],
        componenteId: op.componenteId,
        indicadores: [],
        actividades: [],
      });
      return { cambio: `agregó el producto ${comillas(nombre)}`, nuevo: id };
    }

    case "cambiarProducto": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "producto") return noEsta(op.id, "un producto");
      const p = e.producto;
      const partes: string[] = [];
      if (op.nombre !== undefined) {
        const nombre = limpio(op.nombre);
        if (!nombre) return vacio("El nombre del producto");
        p.nombre = nombre;
      }
      // Solo se cuenta lo que quedó distinto: quien pide el cambio a veces repite lo que ya estaba.
      if (op.objetivoId !== undefined && op.objetivoId !== p.objetivoId) {
        p.objetivoId = op.objetivoId;
        const objetivo = op.objetivoId ? ident.objetivosEspecificos.find((o) => o.id === op.objetivoId) : null;
        partes.push(objetivo ? `lo ató al objetivo ${comillas(objetivo.texto)}` : "lo dejó sin objetivo");
      }
      const codigoDnp = op.codigoDnp === undefined ? p.codigoDnp : (opcional(op.codigoDnp) ?? null);
      if (codigoDnp !== p.codigoDnp) {
        p.codigoDnp = codigoDnp;
        partes.push(codigoDnp ? `le puso el código DNP ${codigoDnp}` : "le quitó el código DNP");
      }
      const unidad = op.unidad === undefined ? p.unidad : (opcional(op.unidad) ?? null);
      if (unidad !== p.unidad) {
        p.unidad = unidad;
        partes.push(unidad ? `le puso la unidad ${comillas(unidad)}` : "le quitó la unidad");
      }
      if (op.sitioIds !== undefined) {
        const sitioIds = [...new Set(op.sitioIds)];
        if ([...sitioIds].sort().join() !== [...p.sitioIds].sort().join()) {
          partes.push(sitioIds.length > 0 ? `lo dejó en ${sitioIds.length} ${sitioIds.length === 1 ? "sitio" : "sitios"}` : "lo dejó sin sitios");
        }
        p.sitioIds = sitioIds;
      }
      if (op.componenteId !== undefined && op.componenteId !== p.componenteId) {
        p.componenteId = op.componenteId;
        partes.push(op.componenteId ? "le cambió el componente del presupuesto" : "lo soltó del componente del presupuesto");
      }
      if (op.principal !== undefined) {
        if (op.principal) for (const otro of modelo.preparacion.productos) delete otro.principal;
        if (op.principal) p.principal = true;
        else delete p.principal;
        partes.push(op.principal ? "lo dejó como producto principal" : "ya no es el producto principal elegido");
      }
      return { cambio: `cambió el producto ${comillas(p.nombre)}${partes.length > 0 ? `: ${partes.join(", ")}` : ""}` };
    }

    case "agregarIndicador": {
      const e = buscar(modelo, op.productoId);
      if (e?.tipo !== "producto") return noEsta(op.productoId, "un producto");
      const nombre = limpio(op.nombre);
      if (!nombre) return vacio("El nombre del indicador");
      const id = nuevoId();
      e.producto.indicadores.push({
        id,
        codigoDnp: opcional(op.codigoDnp) ?? null,
        nombre,
        unidad: opcional(op.unidad) ?? null,
        meta: { valor: null, respaldo: { tipo: "sin_respaldo", nota: null }, actualizadoPor: autor, actualizadoEn: en },
      });
      return { cambio: `agregó el indicador ${comillas(nombre)} a ${comillas(e.producto.nombre)}`, nuevo: id };
    }

    case "cambiarIndicador": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "indicador") return noEsta(op.id, "un indicador");
      if (op.nombre !== undefined) {
        const nombre = limpio(op.nombre);
        if (!nombre) return vacio("El nombre del indicador");
        e.indicador.nombre = nombre;
      }
      if (op.codigoDnp !== undefined) e.indicador.codigoDnp = opcional(op.codigoDnp) ?? null;
      if (op.unidad !== undefined) e.indicador.unidad = opcional(op.unidad) ?? null;
      return { cambio: `cambió el indicador ${comillas(e.indicador.nombre)}` };
    }

    case "agregarActividad": {
      const e = buscar(modelo, op.productoId);
      if (e?.tipo !== "producto") return noEsta(op.productoId, "un producto");
      const nombre = limpio(op.nombre);
      if (!nombre) return vacio("El nombre de la actividad");
      const id = nuevoId();
      e.producto.actividades.push({ id, nombre, etapa: op.etapa, cronogramaId: null });
      return { cambio: `agregó la actividad ${comillas(nombre)} a ${comillas(e.producto.nombre)}`, nuevo: id };
    }

    case "cambiarActividad": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "actividad") return noEsta(op.id, "una actividad");
      if (op.nombre !== undefined) {
        const nombre = limpio(op.nombre);
        if (!nombre) return vacio("El nombre de la actividad");
        e.actividad.nombre = nombre;
      }
      if (op.etapa !== undefined) e.actividad.etapa = op.etapa;
      if (op.partidaIds !== undefined) {
        const suyos = new Set(op.partidaIds);
        for (const a of modelo.preparacion.productos.flatMap((p) => p.actividades)) {
          if (a.partidaIds) a.partidaIds = a.partidaIds.filter((id) => !suyos.has(id));
        }
        e.actividad.partidaIds = [...suyos];
      }
      if (op.productoId !== undefined && op.productoId !== e.producto.id) {
        const destino = buscar(modelo, op.productoId);
        if (destino?.tipo !== "producto") return noEsta(op.productoId, "un producto");
        e.producto.actividades = e.producto.actividades.filter((a) => a.id !== e.actividad.id);
        // Sus ítems son del componente de antes.
        if (destino.producto.componenteId !== e.producto.componenteId) delete e.actividad.partidaIds;
        destino.producto.actividades.push(e.actividad);
        return { cambio: `pasó la actividad ${comillas(e.actividad.nombre)} a ${comillas(destino.producto.nombre)}` };
      }
      const items = op.partidaIds && e.actividad.partidaIds!.length;
      if (items !== undefined) return { cambio: `dejó ${items === 1 ? "un ítem" : `${items} ítems`} del presupuesto en la actividad ${comillas(e.actividad.nombre)}` };
      return { cambio: `cambió la actividad ${comillas(e.actividad.nombre)}` };
    }

    case "agregarAlineacion": {
      const programa = limpio(op.programa);
      if (!programa) return vacio("El programa");
      const id = nuevoId();
      ident.alineacion.push({ id, instrumento: op.instrumento, programa, meta: opcional(op.meta) ?? null });
      return { cambio: `agregó la alineación con ${comillas(programa)}`, nuevo: id };
    }

    case "cambiarAlineacion": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "alineacion") return noEsta(op.id, "una alineación");
      if (op.instrumento !== undefined) e.alineacion.instrumento = op.instrumento;
      if (op.programa !== undefined) {
        const programa = limpio(op.programa);
        if (!programa) return vacio("El programa");
        e.alineacion.programa = programa;
      }
      if (op.meta !== undefined) e.alineacion.meta = opcional(op.meta) ?? null;
      return { cambio: `cambió la alineación con ${comillas(e.alineacion.programa)}` };
    }

    case "agregarRiesgo": {
      const descripcion = limpio(op.descripcion);
      if (!descripcion) return vacio("La descripción del riesgo");
      const problema = revisarNivelRiesgo(modelo, op.nivel, op.refId);
      if (problema) return { error: problema };
      const id = nuevoId();
      modelo.preparacion.riesgos.push({
        id,
        nivel: op.nivel,
        refId: op.refId,
        tipo: op.tipo,
        descripcion,
        probabilidad: op.probabilidad,
        impacto: op.impacto,
        efectos: limpio(op.efectos),
        mitigacion: limpio(op.mitigacion),
        ...(op.supuesto?.trim() ? { supuesto: limpio(op.supuesto) } : {}),
      });
      return { cambio: `agregó el riesgo ${comillas(descripcion)}`, nuevo: id };
    }

    case "cambiarRiesgo": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "riesgo") return noEsta(op.id, "un riesgo");
      const r = e.riesgo;
      if (op.nivel !== undefined || op.refId !== undefined) {
        const nivel = op.nivel ?? r.nivel;
        const refId = op.refId !== undefined ? op.refId : nivel === "proposito" ? null : r.refId;
        const problema = revisarNivelRiesgo(modelo, nivel, refId);
        if (problema) return { error: problema };
        Object.assign(r, { nivel, refId });
      }
      if (op.descripcion !== undefined) {
        const descripcion = limpio(op.descripcion);
        if (!descripcion) return vacio("La descripción del riesgo");
        r.descripcion = descripcion;
      }
      if (op.tipo !== undefined) r.tipo = op.tipo;
      if (op.probabilidad !== undefined) r.probabilidad = op.probabilidad;
      if (op.impacto !== undefined) r.impacto = op.impacto;
      if (op.efectos !== undefined) r.efectos = limpio(op.efectos);
      if (op.mitigacion !== undefined) r.mitigacion = limpio(op.mitigacion);
      if (op.supuesto !== undefined) r.supuesto = limpio(op.supuesto);
      return { cambio: `cambió el riesgo ${comillas(r.descripcion)}` };
    }

    case "agregarAlternativa": {
      const nombre = limpio(op.nombre);
      if (!nombre) return vacio("El nombre de la alternativa");
      const alternativas = modelo.preparacion.alternativas;
      // La primera es la del proyecto mientras no se diga otra cosa.
      const seleccionada = op.seleccionada || !alternativas.some((a) => a.seleccionada);
      if (seleccionada) for (const a of alternativas) a.seleccionada = false;
      const id = nuevoId();
      alternativas.push({
        id,
        nombre,
        descripcion: limpio(op.descripcion),
        motivo: limpio(op.motivo),
        seleccionada,
        costoInversion: vacioDato(),
      });
      return { cambio: `agregó la alternativa ${comillas(nombre)}${seleccionada ? " como la del proyecto" : ""}`, nuevo: id };
    }

    case "cambiarAlternativa": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "alternativa") return noEsta(op.id, "una alternativa");
      const a = e.alternativa;
      if (op.nombre !== undefined) {
        const nombre = limpio(op.nombre);
        if (!nombre) return vacio("El nombre de la alternativa");
        a.nombre = nombre;
      }
      if (op.descripcion !== undefined) a.descripcion = limpio(op.descripcion);
      if (op.motivo !== undefined) a.motivo = limpio(op.motivo);
      if (op.seleccionada === true && !a.seleccionada) {
        for (const otra of modelo.preparacion.alternativas) otra.seleccionada = otra.id === a.id;
        return { cambio: `eligió la alternativa ${comillas(a.nombre)} como la del proyecto` };
      }
      if (op.seleccionada === false && a.seleccionada) {
        a.seleccionada = false;
        return { cambio: `dejó la alternativa ${comillas(a.nombre)} sin elegir` };
      }
      return { cambio: `cambió la alternativa ${comillas(a.nombre)}` };
    }

    case "agregarNecesidad": {
      const bien = limpio(op.bien);
      const unidad = limpio(op.unidad);
      if (!bien) return vacio("El bien o servicio");
      const anios = aniosValidos(op.anios);
      if ("error" in anios) return anios;
      const id = nuevoId();
      modelo.preparacion.necesidades.push({ id, bien, unidad, serie: anios.map((anio) => ({ anio, oferta: vacioDato(), demanda: vacioDato() })) });
      return { cambio: `agregó la necesidad ${comillas(bien)}`, nuevo: id };
    }

    case "cambiarNecesidad": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "necesidad") return noEsta(op.id, "una necesidad");
      const n = e.necesidad;
      if (op.bien !== undefined) {
        const bien = limpio(op.bien);
        if (!bien) return vacio("El bien o servicio");
        n.bien = bien;
      }
      if (op.unidad !== undefined) n.unidad = limpio(op.unidad);
      if (op.anios !== undefined) {
        const anios = aniosValidos(op.anios);
        if ("error" in anios) return anios;
        n.serie = conAnios(n.serie, anios, (anio) => ({ anio, oferta: vacioDato(), demanda: vacioDato() }));
      }
      return { cambio: `cambió la necesidad ${comillas(n.bien)}` };
    }

    case "operacion": {
      const prep = modelo.preparacion;
      const nueva = !prep.operacion;
      const operacion = prep.operacion ?? {
        responsable: "",
        descripcion: "",
        costoAnual: vacioDato(),
      };
      if (op.responsable !== undefined) operacion.responsable = limpio(op.responsable);
      if (op.descripcion !== undefined) operacion.descripcion = limpio(op.descripcion);
      if (!operacion.responsable) return vacio("Quién opera y mantiene");
      prep.operacion = operacion;
      return { cambio: nueva ? `dejó a ${comillas(operacion.responsable)} a cargo de la operación y el mantenimiento` : "cambió la operación y el mantenimiento" };
    }

    case "agregarBeneficio": {
      const descripcion = limpio(op.descripcion);
      const unidad = limpio(op.unidad);
      if (!descripcion) return vacio("La descripción del beneficio");
      const anios = aniosValidos(op.anios);
      if ("error" in anios) return anios;
      const id = nuevoId();
      modelo.preparacion.beneficios.push({ id, tipo: op.tipo, descripcion, unidad, serie: anios.map((anio) => ({ anio, cantidad: vacioDato(), valorUnitario: vacioDato() })) });
      return { cambio: `agregó el beneficio ${comillas(descripcion)}`, nuevo: id };
    }

    case "cambiarBeneficio": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "beneficio") return noEsta(op.id, "un beneficio");
      const b = e.beneficio;
      if (op.tipo !== undefined) b.tipo = op.tipo;
      if (op.descripcion !== undefined) {
        const descripcion = limpio(op.descripcion);
        if (!descripcion) return vacio("La descripción del beneficio");
        b.descripcion = descripcion;
      }
      if (op.unidad !== undefined) b.unidad = limpio(op.unidad);
      if (op.anios !== undefined) {
        const anios = aniosValidos(op.anios);
        if ("error" in anios) return anios;
        b.serie = conAnios(b.serie, anios, (anio) => ({ anio, cantidad: vacioDato(), valorUnitario: vacioDato() }));
      }
      return { cambio: `cambió el beneficio ${comillas(b.descripcion)}` };
    }

    case "clasificarRpc": {
      const ev = modelo.evaluacion;
      if (!ev.parametros) return { error: "Elige primero los parámetros de la evaluación." };
      const beneficio = op.clave.startsWith("beneficio:");
      const activo = op.clave.startsWith("activo:");
      if (beneficio && !modelo.preparacion.beneficios.some((b) => "beneficio:" + b.id === op.clave)) return { error: "El beneficio ya no existe." };
      if (!beneficio && !/^(?:(?:partida|activo):.+|aiu_administracion|aiu_utilidad|gerencia|interventoria|polizas|fiducia|operacion)$/.test(op.clave)) return { error: "El concepto RPC no se puede clasificar." };
      const ultimaFila = beneficio ? 365 : activo ? 19 : 23;
      if (op.fila !== null && (!Number.isInteger(op.fila) || op.fila < 3 || op.fila > ultimaFila)) return { error: "La fila no pertenece a la hoja de este concepto." };
      const filas = ev.clasificaciones?.filter((c) => c.clave !== op.clave) ?? [];
      if (op.fila !== null) filas.push({ clave: op.clave, fila: op.fila });
      ev.clasificaciones = filas;
      if (ev.desgloses) ev.desgloses = ev.desgloses.filter((d) => "partida:" + d.partidaId !== op.clave);
      return { cambio: op.fila === null ? `quitó la clasificación de ${op.clave}` : `clasificó ${op.clave} con la fila ${op.fila}` };
    }

    case "desglosarInsumo": {
      const ev = modelo.evaluacion;
      if (!ev.parametros) return { error: "Elige primero los parámetros de la evaluación." };
      if (op.partes.length === 0 || op.partes.some((p) => !Number.isInteger(p.fila) || p.fila < 3 || p.fila > 23 || !(p.valor > 0))) {
        return { error: "Cada parte lleva la fila de un insumo, de 3 a 23, y su valor en pesos." };
      }
      if (new Set(op.partes.map((p) => p.fila)).size !== op.partes.length) return { error: "Un insumo está dos veces: suma sus valores en una sola parte." };
      ev.desgloses = [...(ev.desgloses ?? []).filter((d) => d.partidaId !== op.partidaId), { partidaId: op.partidaId, partes: op.partes, respaldo: op.respaldo }];
      ev.clasificaciones = (ev.clasificaciones ?? []).filter((c) => c.clave !== "partida:" + op.partidaId);
      return { cambio: `desglosó por insumo el ítem ${op.partidaId}` };
    }

    case "evaluacion": {
      const ev = modelo.evaluacion;
      const partes: string[] = [];
      if (op.metodo !== undefined) {
        ev.metodo = op.metodo;
        partes.push(op.metodo ? `el método en ${NOMBRE_METODO[op.metodo]}` : "el método sin fijar");
      }
      if (op.anioInicio !== undefined) {
        if (op.anioInicio !== null && (!Number.isInteger(op.anioInicio) || op.anioInicio < 1990 || op.anioInicio > 2100)) return { error: "El año 0 va de 1990 a 2100." };
        ev.anioInicio = op.anioInicio;
        partes.push(op.anioInicio === null ? "el año 0 sin fijar" : `el año 0 en ${op.anioInicio}`);
      }
      if (op.horizonteAnios !== undefined) {
        if (op.horizonteAnios !== null && (!Number.isInteger(op.horizonteAnios) || op.horizonteAnios < 1 || op.horizonteAnios > 50)) {
          return { error: "El horizonte de evaluación va de 1 a 50 años." };
        }
        ev.horizonteAnios = op.horizonteAnios;
        partes.push(op.horizonteAnios === null ? "el horizonte sin fijar" : `el horizonte en ${op.horizonteAnios} años`);
      }
      if (op.parametros !== undefined) {
        const nuevo = opcional(op.parametros) ?? null;
        if (nuevo !== ev.parametros) {
          delete ev.clasificaciones;
          delete ev.desgloses;
        }
        ev.parametros = nuevo;
        partes.push(ev.parametros ? `los parámetros ${ev.parametros}` : "los parámetros sin elegir");
      }
      if (partes.length === 0) return { error: "Di qué cambia de la evaluación: método, año 0, horizonte o parámetros." };
      return { cambio: `dejó en la evaluación ${partes.join(", ")}` };
    }

    case "metaVigencia": {
      const e = buscar(modelo, op.indicadorId);
      if (e?.tipo !== "indicador") return noEsta(op.indicadorId, "un indicador");
      if (!Number.isInteger(op.vigencia) || op.vigencia < 1990 || op.vigencia > 2100) return { error: "La vigencia va de 1990 a 2100." };
      const prog = modelo.programacion;
      const otras = prog.metasPorVigencia.filter((m) => !(m.indicadorId === op.indicadorId && m.vigencia === op.vigencia));
      const nombre = comillas(e.indicador.nombre);
      if (op.meta === null) {
        if (otras.length === prog.metasPorVigencia.length) return { error: `${nombre} no tiene meta en ${op.vigencia}.` };
        prog.metasPorVigencia = otras;
        return { cambio: `quitó la meta de ${nombre} en ${op.vigencia}` };
      }
      if (!Number.isFinite(op.meta)) return { error: "La meta es un número." };
      prog.metasPorVigencia = [...otras, { indicadorId: op.indicadorId, vigencia: op.vigencia, meta: op.meta }].sort(
        (a, b) => a.indicadorId.localeCompare(b.indicadorId) || a.vigencia - b.vigencia,
      );
      return { cambio: `fijó la meta de ${nombre} en ${op.vigencia} en ${valorTexto(op.meta)}` };
    }

    case "agregarFuente": {
      const entidad = limpio(op.entidad);
      if (!entidad) return vacio("Quién aporta");
      if (!Number.isInteger(op.vigencia) || op.vigencia < 1990 || op.vigencia > 2100) return { error: "La vigencia va de 1990 a 2100." };
      const id = nuevoId();
      modelo.programacion.fuentes.push({ id, tipo: op.tipo, entidad, vigencia: op.vigencia, valor: vacioDato() });
      return { cambio: `agregó la fuente ${comillas(entidad)} en ${op.vigencia}`, nuevo: id };
    }

    case "cambiarFuente": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "fuente") return noEsta(op.id, "una fuente de financiación");
      const f = e.fuente;
      if (op.entidad !== undefined) {
        const entidad = limpio(op.entidad);
        if (!entidad) return vacio("Quién aporta");
        f.entidad = entidad;
      }
      if (op.tipo !== undefined) f.tipo = op.tipo;
      if (op.vigencia !== undefined) {
        if (!Number.isInteger(op.vigencia) || op.vigencia < 1990 || op.vigencia > 2100) return { error: "La vigencia va de 1990 a 2100." };
        f.vigencia = op.vigencia;
      }
      return { cambio: `cambió la fuente ${comillas(f.entidad)}` };
    }

    case "agregarFocalizacion": {
      const categoria = limpio(op.categoria);
      if (!categoria) return vacio("La categoría");
      const id = nuevoId();
      modelo.programacion.focalizacion.push({ id, categoria, beneficiarios: vacioDato() });
      return { cambio: `agregó la focalización ${comillas(categoria)}`, nuevo: id };
    }

    case "cambiarFocalizacion": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "focalizacion") return noEsta(op.id, "una categoría de focalización");
      const categoria = limpio(op.categoria);
      if (!categoria) return vacio("La categoría");
      e.focalizacion.categoria = categoria;
      return { cambio: `cambió la focalización a ${comillas(categoria)}` };
    }

    case "quitar":
      return quitar(modelo, op.id);

    case "fijarDato": {
      const dato = datoEn(modelo, op.ruta);
      const nombre = nombreDato(modelo, op.ruta);
      if (!dato || !nombre) return { error: "Esa cifra no está en el modelo. Usa los ids del modelo tal como vienen." };
      const { ruta } = op;
      if (ruta.dato === "costo_alternativa" && modelo.preparacion.alternativas.some((a) => a.id === ruta.id && a.seleccionada)) {
        return { error: "El costo de la alternativa del proyecto sale del presupuesto. Solo se fija el de las alternativas que no se eligieron." };
      }
      const esMagnitud = op.ruta.dato === "magnitud";
      if (op.valor !== null && esMagnitud !== (typeof op.valor === "object")) {
        return { error: esMagnitud ? "La magnitud lleva cantidad, unidad y año." : `${nombre} es un número.` };
      }
      if (typeof op.valor === "number" && op.ruta.dato !== "meta" && op.valor < 0) return { error: `${nombre} no puede ser negativa.` };
      const antes = dato.valor;
      Object.assign(dato, { valor: op.valor, respaldo: op.respaldo, actualizadoPor: autor, actualizadoEn: en });
      const mismo = JSON.stringify(antes) === JSON.stringify(op.valor);
      return {
        cambio: mismo
          ? `dejó ${nombre} ${RESPALDO_TEXTO[op.respaldo.tipo]}`
          : `fijó ${nombre} en ${valorTexto(op.valor)} (${RESPALDO_TEXTO[op.respaldo.tipo]})`,
      };
    }
  }
}

/**
 * Quita un elemento y lo que dependía de él: una causa o un efecto directo se
 * lleva sus indirectos, un objetivo deja sus productos sin objetivo, un sitio
 * sale de los productos, una causa sale de los objetivos que la atendían y un
 * producto o una actividad se lleva sus riesgos. La operación y el
 * mantenimiento se quitan con el id `ID_OPERACION`.
 */
function quitar(modelo: ModeloMga, id: string): Paso {
  if (id === ID_OPERACION) {
    if (!modelo.preparacion.operacion) return { error: "El modelo no tiene operación y mantenimiento." };
    modelo.preparacion.operacion = null;
    return { cambio: "quitó la operación y el mantenimiento" };
  }
  const e = buscar(modelo, id);
  if (!e) return { error: `No hay nada con el id ${id} en el modelo. Usa los ids del modelo tal como vienen.` };
  const ident = modelo.identificacion;
  const texto = comillas(textoDe(e));
  switch (e.tipo) {
    case "causa":
    case "efecto": {
      const arbol = e.tipo === "causa" ? "causas" : "efectos";
      const fuera = new Set([id, ...ident[arbol].filter((n) => n.padreId === id).map((n) => n.id)]);
      ident[arbol] = ident[arbol].filter((n) => !fuera.has(n.id));
      if (e.tipo === "causa") {
        for (const o of ident.objetivosEspecificos) o.causaIds = o.causaIds.filter((c) => !fuera.has(c));
      }
      const hijos = fuera.size - 1;
      return { cambio: `quitó ${NOMBRE_ELEMENTO[e.tipo]} ${texto}${hijos > 0 ? ` con ${hijos === 1 ? (e.tipo === "causa" ? "su indirecta" : "su indirecto") : `sus ${hijos} ${e.tipo === "causa" ? "indirectas" : "indirectos"}`}` : ""}` };
    }
    case "objetivo":
      ident.objetivosEspecificos = ident.objetivosEspecificos.filter((o) => o.id !== id);
      for (const p of modelo.preparacion.productos) if (p.objetivoId === id) p.objetivoId = null;
      break;
    case "sitio":
      modelo.sitios = modelo.sitios.filter((s) => s.id !== id);
      for (const p of modelo.preparacion.productos) p.sitioIds = p.sitioIds.filter((s) => s !== id);
      break;
    case "producto": {
      modelo.preparacion.productos = modelo.preparacion.productos.filter((p) => p.id !== id);
      const fuera = quitarRiesgosDe(modelo, [id, ...e.producto.actividades.map((a) => a.id)]);
      return { cambio: `quitó ${NOMBRE_ELEMENTO[e.tipo]} ${texto}${fuera}` };
    }
    case "indicador": {
      e.producto.indicadores = e.producto.indicadores.filter((i) => i.id !== id);
      const prog = modelo.programacion;
      const antes = prog.metasPorVigencia.length;
      prog.metasPorVigencia = prog.metasPorVigencia.filter((m) => m.indicadorId !== id);
      const n = antes - prog.metasPorVigencia.length;
      return { cambio: `quitó ${NOMBRE_ELEMENTO[e.tipo]} ${texto}${n === 0 ? "" : n === 1 ? " con su meta por vigencia" : ` con sus ${n} metas por vigencia`}` };
    }
    case "actividad": {
      e.producto.actividades = e.producto.actividades.filter((a) => a.id !== id);
      return { cambio: `quitó ${NOMBRE_ELEMENTO[e.tipo]} ${texto}${quitarRiesgosDe(modelo, [id])}` };
    }
    case "alineacion":
      ident.alineacion = ident.alineacion.filter((a) => a.id !== id);
      break;
    case "riesgo":
      modelo.preparacion.riesgos = modelo.preparacion.riesgos.filter((r) => r.id !== id);
      break;
    case "alternativa":
      modelo.preparacion.alternativas = modelo.preparacion.alternativas.filter((a) => a.id !== id);
      break;
    case "necesidad":
      modelo.preparacion.necesidades = modelo.preparacion.necesidades.filter((n) => n.id !== id);
      break;
    case "beneficio":
      modelo.preparacion.beneficios = modelo.preparacion.beneficios.filter((b) => b.id !== id);
      break;
    case "fuente":
      modelo.programacion.fuentes = modelo.programacion.fuentes.filter((f) => f.id !== id);
      break;
    case "focalizacion":
      modelo.programacion.focalizacion = modelo.programacion.focalizacion.filter((f) => f.id !== id);
      break;
    case "participante":
      ident.participantes = ident.participantes.filter((p) => p.id !== id);
      break;
    case "caracteristica":
      ident.poblacion.caracteristicas = ident.poblacion.caracteristicas.filter((c) => c.id !== id);
      break;
    case "seguimiento":
      ident.indicadoresObjetivo = ident.indicadoresObjetivo?.filter((i) => i.id !== id);
      modelo.programacion.indicadoresGestion = modelo.programacion.indicadoresGestion?.filter((i) => i.id !== id);
      break;
  }
  return { cambio: `quitó ${NOMBRE_ELEMENTO[e.tipo]} ${texto}` };
}

/** Quita los riesgos de los elementos que se van y dice cuántos, para la frase del cambio. */
function quitarRiesgosDe(modelo: ModeloMga, ids: readonly string[]): string {
  const fuera = new Set(ids);
  const antes = modelo.preparacion.riesgos.length;
  modelo.preparacion.riesgos = modelo.preparacion.riesgos.filter((r) => !r.refId || !fuera.has(r.refId));
  const n = antes - modelo.preparacion.riesgos.length;
  return n === 0 ? "" : n === 1 ? " con su riesgo" : ` con sus ${n} riesgos`;
}

/** Si un respaldo lo dejó el equipo o una cita: lo que Hugo no pisa con otro valor. */
export function respaldoFijado(respaldo: Respaldo): boolean {
  return respaldo.tipo !== "sin_respaldo";
}
