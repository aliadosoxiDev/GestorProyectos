import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { motivoVersionModelo } from "./enums";
import { proyectos } from "./proyectos";

/**
 * El documento del expediente que respalda un dato: la versión que se leyó, la
 * página y el fragmento citado, para encontrarlo de nuevo cuando el documento
 * cambie de versión.
 */
export type CitaRespaldo = {
  /** Cuenta que conectó Claude. El origen sigue siendo el documento o el cálculo. */
  claudePor?: string;
  documentoId: string;
  versionId: string;
  /** Nombre del documento, para mostrarlo sin otra consulta. */
  documento: string;
  pagina: number | null;
  fragmento: string;
};

/**
 * De dónde sale un dato del modelo (ver `docs/planes/2026-12-marco-logico-y-coherencia.md`).
 * `con_fuente`: una cita verificada al expediente. `confirmado`: lo fijó una
 * persona, con o sin documento (conserva la cita si la tenía). `sin_respaldo`:
 * lo propuso Hugo sin cita o falta. "Contradictorio" no es un respaldo: lo
 * calcula el código comparando datos.
 */
/** Qué cuenta una meta en el alcance: las sedes que reciben unos componentes (sin ninguno, todas) o sus unidades. */
export type MedidaAlcance = { mide: "sedes" | "unidades"; componentes: string[] };

export type Respaldo =
  | { tipo: "con_fuente"; cita: CitaRespaldo }
  | {
      tipo: "confirmado";
      por: string;
      cita: CitaRespaldo | null;
      /** La cifra la contó el código en el alcance que confirmó el equipo, y se vuelve a contar al armar. */
      alcance?: MedidaAlcance;
    }
  /** `nota`: lo que se sabe de su origen sin poder citarlo (p. ej. la fuente que escribió Hugo en la idea). */
  | { tipo: "sin_respaldo"; nota: string | null };

/**
 * Una cifra del modelo con su respaldo y quién la dejó así. `valor` null es un
 * dato que falta. `actualizadoPor` es null cuando la dejó el armado o Hugo.
 */
export type Dato<T> = { valor: T | null; respaldo: Respaldo; actualizadoPor: string | null; actualizadoEn: string };

export type InstrumentoAlineacion = "pnd" | "departamental" | "municipal" | "sectorial" | "reconstruccion";

/** Una causa o un efecto del árbol de problemas. `padreId` null: directo. Uno indirecto apunta a su directo. */
export type NodoArbolMga = { id: string; texto: string; padreId: string | null };

export type ParticipanteMga = {
  id: string;
  actor: string;
  entidad: string;
  posicion: "cooperante" | "beneficiario" | "oponente" | "perjudicado";
  interes: string;
  contribucion: string;
};

export type ObjetivoEspecificoMga = { id: string; texto: string; causaIds: string[] };

export type AfectacionOxiR = {
  estadoPrevio: string;
  evento: string;
  dano: string;
  registro: string;
  intervencion: string;
  relacion: string;
  evidencias: CitaRespaldo[];
  acreditadaPor: string;
  acreditadaEn: string;
};

/**
 * En OXI-R, lo que prueba que el sismo afectó los municipios del proyecto:
 * citas del reporte de la UNGRD o de la certificación que los nombran.
 */
export type SoporteTerritorioMga = { evidencias: CitaRespaldo[]; acreditadoPor: string; acreditadoEn: string };

/** Sede o sitio de intervención: donde se cuentan beneficiarios, cantidades y, en OXI-R, la afectación. */
export type SitioMga = {
  id: string;
  nombre: string;
  /** Código DANE de la sede educativa, de la IPS u otro registro oficial del sitio. */
  codigoOficial: string | null;
  /** Nombre del municipio en DIVIPOLA (`features/catalogos/divipola.ts`). */
  municipio: string;
  /** Latitud y longitud. */
  coordenadas: [number, number] | null;
  beneficiarios: Dato<number>;
  afectacion?: AfectacionOxiR | null;
};

export type IndicadorMga = { id: string; codigoDnp: string | null; nombre: string; unidad: string | null; meta: Dato<number> };

/**
 * Un indicador de seguimiento que no es de producto: el que mide el objetivo
 * general o uno de gestión (informes de interventoría, convenios suscritos).
 */
export type IndicadorSeguimientoMga = {
  id: string;
  /** Código del catálogo del DNP. Lo llevan los de gestión. */
  codigoDnp: string | null;
  nombre: string;
  unidad: string | null;
  meta: Dato<number>;
  /** El documento con que se comprueba. */
  verificacion: string;
};

export type ActividadMga = {
  id: string;
  nombre: string;
  etapa: "preinversion" | "inversion" | "operacion";
  /** La actividad del cronograma de Estructuración que la programa, si la hay. */
  cronogramaId: string | null;
  /**
   * Los ítems del presupuesto que ejecuta: de ellos sale su costo. Un ítem es
   * de una sola actividad. Si el producto tiene una sola, son todos los de su
   * componente y no hace falta decirlo.
   */
  partidaIds?: string[];
};

/** Un producto de la cadena de valor: atiende un objetivo específico y lo costea un componente del presupuesto. */
export type ProductoMga = {
  id: string;
  /** Null mientras no se sepa qué objetivo atiende: lo marca la revisión de coherencia. */
  objetivoId: string | null;
  codigoDnp: string | null;
  nombre: string;
  unidad: string | null;
  sitioIds: string[];
  /** El componente del presupuesto que lo costea. En la plantilla, un componente es un producto. */
  componenteId: string | null;
  /**
   * El producto principal que eligió el equipo: lleva los costos transversales
   * del presupuesto, como en la MGA. A lo sumo uno. Sin elegir, lo decide
   * `costosDeCadena` por el componente más costoso.
   */
  principal?: boolean;
  indicadores: IndicadorMga[];
  actividades: ActividadMga[];
};

/** Los tipos de riesgo de la MGA, en el orden de la hoja Riesgos de la plantilla. */
export const TIPOS_RIESGO = [
  "administrativo",
  "financiero",
  "natural",
  "operacional",
  "legal",
  "ambiental",
  "costos",
  "calendario",
  "mercado",
  "politico",
  "social",
] as const;
export type TipoRiesgo = (typeof TIPOS_RIESGO)[number];

/** Escala de 1 (raro, insignificante) a 5 (casi seguro, catastrófico), como en la MGA. */
export type EscalaRiesgo = 1 | 2 | 3 | 4 | 5;

/**
 * Un riesgo de la matriz de la MGA. `nivel` dice de qué es: del propósito
 * (el objetivo general, `refId` null), de un producto (`componente`, con el id
 * del producto) o de una actividad (con el id de la actividad).
 */
export type RiesgoMga = {
  id: string;
  nivel: "proposito" | "componente" | "actividad";
  refId: string | null;
  tipo: TipoRiesgo;
  descripcion: string;
  probabilidad: EscalaRiesgo;
  impacto: EscalaRiesgo;
  efectos: string;
  mitigacion: string;
  /** El riesgo dicho como condición que se debe cumplir, para el resumen del proyecto de la MGA. */
  supuesto?: string;
};

/** Los factores de localización de la MGA (sus nombres y su orden, en `features/mga/domain/localizacion.ts`). */
export type FactorLocalizacion =
  | "administrativos"
  | "abastecimiento"
  | "servicios_publicos"
  | "impositiva"
  | "genero"
  | "orden_publico"
  | "topografia"
  | "poblacion"
  | "comunicaciones"
  | "terrenos"
  | "mano_de_obra"
  | "ambientales"
  | "transporte"
  | "otros";

/**
 * Un bien o servicio del estudio de necesidades: cuánto se ofrece y cuánto se
 * demanda cada año. El déficit no se guarda: es demanda menos oferta.
 */
export type NecesidadMga = {
  id: string;
  bien: string;
  unidad: string;
  serie: { anio: number; oferta: Dato<number>; demanda: Dato<number> }[];
};

/**
 * Una alternativa de solución. La seleccionada es la del proyecto y su costo
 * sale del presupuesto: `costoInversion` es para comparar las que no se eligieron.
 */
export type AlternativaMga = {
  id: string;
  nombre: string;
  descripcion: string;
  seleccionada: boolean;
  costoInversion: Dato<number>;
  /** Por qué se eligió o se descartó. */
  motivo: string;
};

/** Quién opera y mantiene lo que deja el proyecto, y cuánto cuesta al año. */
export type OperacionMga = { responsable: string; descripcion: string; costoAnual: Dato<number> };

/** Un beneficio, un costo evitado o un ingreso del proyecto, por año: cantidad y valor unitario en pesos. */
export type BeneficioMga = {
  id: string;
  tipo: "beneficio" | "costo_evitado" | "ingreso";
  descripcion: string;
  unidad: string;
  serie: { anio: number; cantidad: Dato<number>; valorUnitario: Dato<number> }[];
};

/**
 * Cómo se evalúa el proyecto: el método, el horizonte y los parámetros del DNP
 * con que se calcula. El flujo económico y los indicadores no se guardan: los
 * calcula el código con el presupuesto, el cronograma, la operación y los
 * beneficios (`features/evaluacion-economica`). Null mientras nadie lo fije.
 */
export type EvaluacionMga = {
  metodo: "costo_beneficio" | "costo_eficiencia" | null;
  /** El año de la primera inversión: el año 0 del flujo. */
  anioInicio: number | null;
  /** Años que se evalúan después del año 0. */
  horizonteAnios: number | null;
  /** El código de `parametros_evaluacion` con que se calcula. */
  parametros: string | null;
  /** Filas del Excel elegido. Cada concepto pertenece a una sola hoja. */
  clasificaciones?: { clave: string; fila: number }[];
  /** Los ítems que llevan varios insumos, como los de obra. Un ítem va clasificado o desglosado, no los dos. */
  desgloses?: DesgloseInsumos[];
};

/**
 * El valor unitario de un ítem repartido por insumo, como lo dice el análisis
 * de precios unitarios. `partes` suma el valor unitario del presupuesto: si
 * el precio cambia, deja de valer (`partesDeInsumo`).
 */
export type DesgloseInsumos = { partidaId: string; partes: { fila: number; valor: number }[]; respaldo: Respaldo };

/** Cuánto aporta una fuente en una vigencia. Todas juntas suman el valor total del proyecto. */
export type FuenteFinanciacionMga = {
  id: string;
  tipo: "oxi" | "entidad_territorial" | "otra";
  /** Quién aporta: el contribuyente, la entidad territorial u otra. */
  entidad: string;
  vigencia: number;
  valor: Dato<number>;
};

/** Cuántos beneficiarios de una categoría de focalización (víctimas, mujeres, grupos étnicos...). */
export type FocalizacionMga = { id: string; categoria: string; beneficiarios: Dato<number> };

/** Cuánto de la meta de un indicador se cumple en una vigencia. Sumadas dan la meta del indicador. */
export type MetaVigenciaMga = { indicadorId: string; vigencia: number; meta: number };

/**
 * El proyecto de inversión como datos, con la estructura de la MGA. Los
 * agentes proponen cambios, una persona los acepta cuando hace falta, el
 * código calcula y comprueba, y los documentos se generan desde aquí (ver
 * `docs/planes/2026-12-modelo-central-mga.md`). Todo elemento lleva un id que
 * pone el código. Lo que se calcula (valor total, árboles, regionalización)
 * no se guarda.
 */
export type ModeloMga = {
  identificacion: {
    alineacion: { id: string; instrumento: InstrumentoAlineacion; programa: string; meta: string | null }[];
    problema: { enunciado: string; magnitud: Dato<{ cantidad: number; unidad: string; anio: number }> };
    causas: NodoArbolMga[];
    efectos: NodoArbolMga[];
    participantes: ParticipanteMga[];
    poblacion: {
      /** Quiénes son, en palabras. */
      descripcion: string;
      afectada: Dato<number>;
      objetivo: Dato<number>;
      caracteristicas: { id: string; categoria: string; valor: Dato<number> }[];
    };
    objetivoGeneral: string;
    /** Sin el campo, ninguno: un modelo guardado antes no lo trae. */
    indicadoresObjetivo?: IndicadorSeguimientoMga[];
    objetivosEspecificos: ObjetivoEspecificoMga[];
  };
  sitios: SitioMga[];
  /** Solo en OXI-R. Sin el campo o null, nadie ha adjuntado el soporte. */
  soporteTerritorio?: SoporteTerritorioMga | null;
  preparacion: {
    productos: ProductoMga[];
    necesidades: NecesidadMga[];
    alternativas: AlternativaMga[];
    riesgos: RiesgoMga[];
    /** Null mientras nadie diga quién opera y mantiene lo que deja el proyecto. */
    operacion: OperacionMga | null;
    beneficios: BeneficioMga[];
    /** Qué se hace en la alternativa elegida y con qué especificaciones, en palabras. */
    analisisTecnico?: string;
    /** Los factores que pesaron para elegir dónde se hace. */
    factoresLocalizacion?: FactorLocalizacion[];
  };
  evaluacion: EvaluacionMga;
  programacion: {
    metasPorVigencia: MetaVigenciaMga[];
    fuentes: FuenteFinanciacionMga[];
    focalizacion: FocalizacionMga[];
    /** Sin el campo, ninguno: un modelo guardado antes no lo trae. */
    indicadoresGestion?: IndicadorSeguimientoMga[];
  };
};

/**
 * Con qué se armó el modelo por última vez: la idea aprobada, la formulación
 * de donde salieron los árboles y la versión del presupuesto. Si alguna cambió
 * después, el modelo puede estar atrasado.
 */
export type FuentesModeloMga = {
  ideacionId: string | null;
  formulacionId: string | null;
  presupuestoVersion: number | null;
  /** Los conteos del alcance confirmado (`huellaAlcance`). Sin el campo, el modelo no los leyó. */
  alcance?: string | null;
  /** Cuándo empezó el último armado, en ISO. Sin el campo, es de antes de que se guardara. */
  armadoEn?: string;
};

/** El modelo MGA vigente del proyecto. Una fila por proyecto. */
export const modelosMga = pgTable(
  "modelos_mga",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    modelo: jsonb("modelo").$type<ModeloMga>().notNull(),
    /**
     * Sube con cada guardado. Quien guarda dice qué versión leyó, y si alguien
     * guardó en el medio no se pisa su cambio (el patrón de `presupuestos`).
     */
    version: integer("version").notNull().default(1),
    fuentes: jsonb("fuentes").$type<FuentesModeloMga>().notNull(),
    /** Última persona que lo cambió. Null si lo dejó el armado o Hugo. */
    actualizadoPor: usuario("actualizado_por"),
    ...timestamps,
  },
  (t) => [uniqueIndex("modelos_mga_proyecto_idx").on(t.proyectoId)],
).enableRLS();

/**
 * Fotos inmutables del modelo: al declarar el proyecto listo para radicar y al
 * radicarlo. Guardan la versión del modelo con que se tomaron.
 */
export const versionesModeloMga = pgTable(
  "versiones_modelo_mga",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    motivo: motivoVersionModelo("motivo").notNull(),
    /** La `version` de `modelos_mga` que se fotografió. */
    version: integer("version").notNull(),
    modelo: jsonb("modelo").$type<ModeloMga>().notNull(),
    fuentes: jsonb("fuentes").$type<FuentesModeloMga>().notNull(),
    nota: text("nota"),
    creadaPor: usuario("creada_por"),
    creadaEn: timestamp("creada_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("versiones_modelo_mga_proyecto_idx").on(t.proyectoId, t.creadaEn)],
).enableRLS();

export type FilaModeloMga = typeof modelosMga.$inferSelect;
export type VersionModeloMga = typeof versionesModeloMga.$inferSelect;
