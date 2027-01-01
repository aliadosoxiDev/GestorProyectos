import { sql } from "drizzle-orm";
import { boolean, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { faseHilo, type FaseHilo } from "./enums";
import type { ResultadoRequisito } from "./evaluaciones";
import type { CapituloDocumento } from "./formulaciones";
import type { CambioPerfil, HallazgoHilo, MensajeIdea, OpcionHilo, PasoHugo } from "./ideaciones";
import type { ModeloMga } from "./modelos-mga";
import type { FilaPresupuesto, FuenteCifra } from "./presupuestos";
import { proyectos } from "./proyectos";

/**
 * Un hilo de trabajo con el agente de una fase, como los chats de un proyecto
 * de Claude. Los hilos son del equipo, no de una persona: todos los ven y
 * escriben en ellos, y todos trabajan sobre la misma ficha. El principal
 * reúne además las corridas del agente (en ideación, cada vez que se idea).
 */
export const hilos = pgTable(
  "hilos",
  {
    /** Lo genera el navegador al abrir un hilo nuevo, o el servidor para el principal. */
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    fase: faseHilo("fase").notNull(),
    /** El primer mensaje recortado, o el nombre fijo del principal. */
    titulo: text("titulo").notNull(),
    principal: boolean("principal").notNull().default(false),
    creadoPor: usuario("creado_por"),
    ...timestamps,
  },
  (t) => [
    index("hilos_proyecto_fase_idx").on(t.proyectoId, t.fase, t.updatedAt),
    uniqueIndex("hilos_principal_idx").on(t.proyectoId, t.fase).where(sql`${t.principal}`),
  ],
).enableRLS();

export type Hilo = typeof hilos.$inferSelect;

/**
 * Lo que Hugo puede lanzar o proponer desde un hilo de Estructuración o
 * Formulación: trabajo largo (evaluar, armar, preparar los certificados, redactar) o un compromiso
 * (aprobar, declarar listo). Lo lanza el código, nunca la herramienta.
 */
export type AccionFase = "idear" | "aprobar_idea" | "evaluar" | "armar_presupuesto" | "preparar_certificados" | "redactar" | "aprobar_evaluacion" | "aprobar_documento" | "declarar_listo";

/** Un dato que cambia al confirmar una propuesta, para revisarlo en la tarjeta antes de lanzarla. */
export type CambioPropuesto = {
  /** Qué dato es: "Sedes con computadores". */
  dato: string;
  /** Lo que dice hoy la ficha o la idea. Null si no lo dice. */
  antes: string | null;
  despues: string;
  /** El documento con su página, o quién lo dijo. */
  fuente: string | null;
  /** Lo que había propuesto Hugo, si la persona lo corrigió al confirmar. */
  propuesto?: string;
};

/** Lo que Hugo dejó lanzado, o propuesto para que una persona lo confirme, con un mensaje del hilo. */
export type AccionMensajeFase = {
  tipo: AccionFase;
  /** Lo que el equipo pidió que tenga en cuenta: en la redacción, la instrucción; al aprobar, la nota de la revisión. */
  indicaciones: string | null;
  /** Al idear, los datos que cambian. La persona los puede corregir al confirmar. */
  cambios?: CambioPropuesto[];
  /** Cambia el alcance: `propuesto` si hay un cambio por confirmar en la carpeta, `sin-proponer` si solo está en las indicaciones. */
  alcance?: "propuesto" | "sin-proponer";
  /** La evaluación se repite aunque nada haya cambiado desde la anterior. */
  forzar?: boolean;
  /** Lo que se propuso aprobar o rehacer: la idea, la evaluación, o la formulación con la edición del PDF que se revisa. */
  sobre?: { id: string; edicion?: number };
  /**
   * Solo en las que van con tarjeta de propuesta: null mientras nadie la
   * confirma, y quién y cuándo (fecha ISO) la confirmó. Sin el campo, se
   * lanza al guardar la respuesta.
   */
  confirmacion?: { por: string; en: string } | null;
  /** Null mientras se lanza (o espera confirmación). `false` con `motivo` si no se pudo lanzar. */
  lanzada: boolean | null;
  motivo?: string;
};

/** Una herramienta que usó Hugo en un hilo de Estructuración o Formulación. */
export type PasoAgente =
  | PasoHugo
  /** Leyó un capítulo del documento técnico. */
  | { tipo: "capitulo"; capitulo: string }
  /** Leyó el detalle de requisitos de la evaluación. */
  | { tipo: "requisitos"; codigos: string[] }
  /** Dejó lista una acción para lanzar al terminar. */
  | { tipo: "accion"; accion: AccionFase }
  /** Cambió un capítulo del documento o corrigió un requisito de la evaluación. */
  | { tipo: "cambio"; que: string };

/**
 * Lo que se puede corregir del resultado de un requisito. Hugo cambia el
 * veredicto y su explicación. Las comprobaciones solo van si se volvieron a
 * responder, como hace Claude: sin ellas, no se miran ni se tocan.
 */
export type ResultadoCorregible = Pick<ResultadoRequisito, "veredicto" | "justificacion" | "accionRequerida" | "documentosSoporte"> &
  Partial<Pick<ResultadoRequisito, "comprobaciones">>;

/** Estado del armado serializable en el mensaje. La versión de la fila siempre avanza, incluso al deshacer. */
export type FotoArmado = Pick<FilaPresupuesto, "presupuesto" | "cronograma" | "estado" | "error" | "modelo" | "tokensEntrada" | "tokensSalida" | "observaciones" | "documentosOmitidos"> & {
  armandoDesde: string | null;
  finalizadoEn: string | null;
};

/**
 * Un cambio de Hugo en su sitio, con el antes para deshacerlo: un capítulo
 * entero del documento técnico en revisión, el resultado de un requisito de
 * la evaluación en revisión, los vacíos del presupuesto que llenó con un
 * estimado, el modelo MGA entero, con las frases de lo que cambió en él, o los
 * campos de la ficha de una idea en revisión.
 */
export type EdicionFase =
  | {
      tipo: "capitulo";
      formulacionId: string;
      capitulo: string;
      antes: CapituloDocumento;
      despues: CapituloDocumento;
      /** Los fragmentos que cambiaron, para mostrar el antes y el después sin el capítulo entero. */
      fragmentos: { antes: string | null; despues: string | null }[];
    }
  | { tipo: "requisito"; evaluacionId: string; codigo: string; nombre: string; antes: ResultadoCorregible; despues: ResultadoCorregible }
  | {
      tipo: "armado";
      proyectoId: string;
      versionAntes: number;
      totalAntes: number | null;
      totalDespues: number;
      /** Solo en la fila de Postgres. El chat recibe el resumen. */
      copias?: { antes: FotoArmado; despues: FotoArmado };
    }
  | { tipo: "presupuesto"; proyectoId: string; cifras: CifraEstimadaFase[] }
  | { tipo: "modelo"; proyectoId: string; antes: ModeloMga; despues: ModeloMga; cambios: string[] }
  | { tipo: "idea"; ideacionId: string; cambios: CambioPerfil[] };

/**
 * Una cifra del presupuesto que Hugo cambió en su sitio: un vacío que llenó
 * con un estimado porque el equipo se lo pidió, o una cifra que corrigió con
 * un documento del expediente o porque el equipo se la dijo. Deshacerlo la
 * deja como estaba: vacía o con su valor y su fuente de antes.
 */
export type CifraEstimadaFase = {
  /** La cifra con el valor nuevo, como una edición de la tabla (`edicionCifraSchema` en `features/presupuesto/domain/edicion.ts`). */
  donde: { campo: string; valor: number } & Record<string, unknown>;
  /** Qué cifra es, para el equipo: "precio de Estudio de suelos". */
  etiqueta: string;
  /** La fuente que tenía la cifra, para devolverla al deshacer. */
  antes: FuenteCifra | null;
  /** El valor que tenía, si Hugo la corrigió. Sin él, la cifra estaba vacía (un estimado). */
  valorAntes?: number;
  /** Origen `estimado` con la base del estimado, `expediente` con la cita o `equipo` con quien la dijo. */
  fuente: FuenteCifra;
};

/** Lo que hizo Hugo para contestar un mensaje de un hilo de fase. */
export type TrabajoFase = {
  pasos: PasoAgente[];
  paginas: { url: string; titulo: string | null }[];
};

/**
 * Un mensaje de un hilo de Estructuración o Formulación: lo que escribió el
 * equipo y lo que contestó Hugo, con lo que buscó, las respuestas que sugiere
 * y la acción que lanzó, si lanzó una.
 */
export type MensajeFase = {
  id: string;
  hiloId: string;
  de: "equipo" | "hugo";
  texto: string;
  /** Fecha ISO. */
  en: string;
  /** Quién escribió, si fue el equipo. */
  autor: string | null;
  /** En una respuesta de Hugo, el mensaje del equipo que contesta. */
  respondeA: string | null;
  opciones?: OpcionHilo[];
  trabajo?: TrabajoFase;
  accion?: AccionMensajeFase;
  /** Lo que Hugo cambió en su sitio con esta respuesta. */
  edicion?: EdicionFase[];
  /** El equipo deshizo los cambios de `edicion`: cuándo (fecha ISO) y quién. */
  deshecha?: { en: string; por: string };
  /** En Ideación, datos nuevos que encontró en internet. También quedan en el informe de la investigación. */
  hallazgos?: HallazgoHilo[];
  /** En Ideación, el dictamen de la ficha si Hugo la validó al contestar. */
  validacion?: MensajeIdea["validacion"];
  /** Hugo no pudo responder. */
  error?: boolean;
  /** La etapa del proyecto cuando se escribió: un hilo sigue de una etapa a la otra. Los de antes no la traen. */
  etapa?: FaseHilo;
  /** La versión de la idea sobre la que se escribió, en Ideación. */
  ideacionId?: string | null;
};

/** Lo que guarda un mensaje de fase además de las columnas propias. */
export type DatosMensajeFase = Pick<MensajeFase, "opciones" | "trabajo" | "accion" | "edicion" | "deshecha" | "hallazgos" | "validacion" | "error" | "etapa">;
