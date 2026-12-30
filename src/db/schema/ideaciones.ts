import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import {
  estadoIdeacion,
  origenIdeacion,
  type FaseProyecto,
  type LineaInversion,
  type Modalidad,
  type TipoIntervencion,
} from "./enums";
import { hilos } from "./hilos";
import { proyectos } from "./proyectos";

/** De dónde sale un dato de la idea: una página web, un documento del expediente o la biblioteca. */
export type FuenteIdea = {
  titulo: string;
  /** Null si no viene de internet. */
  url: string | null;
  /** Nombre exacto del documento del expediente o de la biblioteca, si sale de ahí. */
  documento: string | null;
  /** Qué dato aporta a la idea. */
  aporta: string;
};

/** Clasificación normativa que Hugo propone. Cada campo es null si no hay base para elegirlo. */
export type ClasificacionSugerida = {
  modalidad: Modalidad | null;
  lineaInversion: LineaInversion | null;
  tipoIntervencion: TipoIntervencion | null;
  /** Id de `TIPOLOGIAS` (ver `features/catalogos/tipologias.ts`). */
  tipologia: string | null;
  fase: FaseProyecto | null;
  justificacion: string;
};

/** Un soporte que habrá que conseguir para el expediente. */
export type SoporteIdea = { documento: string; expide: string; motivo: string };

/** Perfil de la idea de proyecto, con la estructura de la identificación en la MGA. */
export type PerfilIdea = {
  nombre: string;
  resumen: string;
  problema: string;
  causas: string[];
  efectos: string[];
  poblacion: { descripcion: string; cantidad: number | null; fuente: string | null };
  objetivoGeneral: string;
  objetivosEspecificos: string[];
  alternativa: { descripcion: string; productos: string[] };
  localizacion: string;
  /** En Obras por Impuestos para la Reconstrucción, cómo se relaciona con la emergencia. */
  vinculoEmergencia: string | null;
  alineacion: { instrumento: string; como: string }[];
  costoEstimado: { rango: string; base: string } | null;
  clasificacion: ClasificacionSugerida;
  soportes: SoporteIdea[];
  /** Datos que Hugo no pudo confirmar y que el equipo debe conseguir. */
  vacios: string[];
  fuentes: FuenteIdea[];
};

/** Una duda que Hugo le plantea al equipo antes de armar el perfil. */
export type PreguntaIdea = {
  id: string;
  pregunta: string;
  /** Qué encontró que lo deja en duda y qué cambia en el perfil según la respuesta. */
  porQue: string;
  opciones: { id: string; texto: string }[];
};

/** Lo que decidió el equipo ante una pregunta de Hugo, ya resuelto a texto. */
export type RespuestaIdea = { pregunta: string; respuesta: string };

export type SeveridadObservacion = "alta" | "media" | "baja";

/** Una observación del agente validador sobre la idea. */
export type ObservacionIdea = {
  aspecto: string;
  severidad: SeveridadObservacion;
  detalle: string;
  sugerencia: string;
  /** La puso el código, no el modelo: se vuelve a calcular en cada revisión. */
  origen?: "codigo";
};

/** Lo que dijo el validador en su última revisión. Pasa si no hay observaciones de severidad alta. */
export type ValidacionIdea = {
  pasa: boolean;
  resumen: string;
  observaciones: ObservacionIdea[];
};

/**
 * Una cuenta que hizo una herramienta sobre el expediente. Se guarda con la
 * idea para que el cotejo de cifras la reconozca en cualquier turno y chat.
 */
export type CalculoIdea = {
  herramienta: string;
  /** Lo que se pidió calcular: el filtro y las columnas, o la expresión. */
  operacion: string;
  /** Nombres de los documentos que entraron en la cuenta. Vacío en la calculadora. */
  documentos: string[];
  /** Versiones de esos documentos: si una cambia, la cuenta deja de valer. */
  versiones: string[];
  /** Los números que devolvió. */
  cifras: string[];
  /** Solo en la calculadora: los números que alguien escribió para llegar a cada cifra. Las guardadas antes del 2026-12-30 no lo traen. */
  operandos?: Record<string, string[]>;
};

export type CoberturaIdea = {
  completos: string[];
  parciales: string[];
  /** Se extrajeron y no traen texto. En las lecturas sin `enProceso` incluye también los que aún se extraían. */
  sinTexto: string[];
  /** Su texto no se había terminado de extraer. Opcional en las lecturas anteriores a este desglose. */
  enProceso?: string[];
  /** Con texto, pero Hugo no los consultó. Opcional en las lecturas anteriores a este desglose. */
  disponibles?: string[];
  biblioteca: string[];
  copias: { nombre: string; original: string }[];
};

/**
 * Lo que hizo el agente en una corrida, en el orden en que pasó. Queda para
 * que el equipo vea qué consultó y qué decidió, no solo el resultado.
 * `en` es la fecha ISO en que se anotó.
 */
export type EventoIdea =
  | {
      tipo: "investigacion";
      en: string;
      /** Lo que buscó en internet, tal como lo escribió el agente. */
      consultas: string[];
      /** Páginas que trajeron las búsquedas o que leyó. */
      paginas: { url: string; titulo: string | null }[];
      hallazgos: boolean;
      /** Si usó la investigación de la idea anterior en vez de buscar de nuevo. */
      reutilizada?: boolean;
    }
  | {
      tipo: "lectura";
      en: string;
      ronda: number;
      /** Opcional en las lecturas anteriores al desglose por cobertura. */
      cobertura?: CoberturaIdea;
      /** Documentos del expediente que leyó. */
      documentos: string[];
      /** Documentos de la biblioteca de Aliados Oxi que leyó. */
      referencia: string[];
      /** Documentos que no cupieron y no leyó. */
      omitidos: string[];
    }
  | { tipo: "preguntas"; en: string; cantidad: number }
  | {
      tipo: "propuesta";
      en: string;
      ronda: number;
      nombre: string;
      /** El perfil lo escribió Claude en la conversación de una persona y llegó por el conector. */
      enClaude?: true;
    }
  | { tipo: "validacion"; en: string; ronda: number; pasa: boolean; resumen: string; altas: number; observaciones: number };

/**
 * Un cambio que Hugo hizo en el perfil desde el hilo sin lanzar otra versión
 * (ver `features/ideacion/domain/edicion.ts`). Sin `operacion`, reescribió un campo:
 * `campo` es una clave de `CAMPOS_EDITABLES` o de `CAMPOS_DE_VALOR` e
 * `indice`, la posición (desde 1) si es una lista. Con `agregar` o `quitar`,
 * sumó o sacó un elemento de una lista y `indice` es su posición. `antes` y
 * `despues` son el texto que se muestra (vacío del lado que no existe), y
 * `valorAntes` y `valorDespues`, el valor exacto cuando no es texto, para
 * poder deshacerlo.
 */
export type CambioPerfil = {
  campo: string;
  indice: number | null;
  antes: string;
  despues: string;
  operacion?: "agregar" | "quitar";
  valorAntes?: unknown;
  valorDespues?: unknown;
};

/**
 * Una respuesta que Hugo le sugiere al equipo para mandarle con un clic:
 * `etiqueta` es el texto del botón y `mensaje`, lo que se le manda. Con
 * `accion: "idear"` el clic no le escribe a Hugo: lanza la ideación con
 * `mensaje` como indicaciones.
 */
export type OpcionHilo = { etiqueta: string; mensaje: string; accion?: "idear" };

/** Una herramienta que usó Hugo al contestar en el hilo, en el orden en que la usó. */
export type PasoHugo =
  /** Buscó en internet. */
  | { tipo: "web"; consulta: string }
  /** Consultó un catálogo de precios que trae la app: acuerdo marco o precios unitarios. */
  | { tipo: "precios"; consulta: string }
  /** Leyó una página o un PDF de internet. */
  | { tipo: "pagina"; url: string }
  | { tipo: "hilos"; consulta: string }
  /** Buscó palabras en la biblioteca de Aliados Oxi. */
  | { tipo: "biblioteca"; consulta: string }
  /** Leyó un documento de la biblioteca (su título, o su id si no se encontró). */
  | { tipo: "referencia"; documento: string }
  /** Hizo cuentas con la calculadora: las etiquetas de cada una. */
  | { tipo: "calculo"; etiquetas: string[] }
  /** Cambió la ficha con editarFicha: las etiquetas de lo aplicado y cuántas operaciones rechazó el código. */
  | { tipo: "edicion"; aplicados: string[]; rechazos: number }
  /** Pasó la ficha por el validador. `pasa` es null si la llamada falló. */
  | { tipo: "validacion"; pasa: boolean | null }
  /** Revisó qué le falta al proyecto con queFalta. `cuantos` es null si la llamada falló o no ha terminado. */
  | { tipo: "pendientes"; cuantos: number | null }
  /** Revisó la carpeta de Drive vinculada, y qué archivo buscó en ella si buscó uno. */
  | { tipo: "drive"; archivo: string | null }
  /** Cruzó dos cuadros del expediente. */
  | { tipo: "cruce"; a: string; b: string }
  /** Corrió Python sobre archivos del expediente. `ok` es null si no ha terminado. */
  | { tipo: "codigo"; proposito: string; codigo: string; ok: boolean | null }
  /** Leyó un documento del expediente. */
  | { tipo: "expediente"; documento: string }
  /** Buscó palabras o tablas en el texto del expediente. */
  | { tipo: "busquedaExpediente"; consulta: string };

/**
 * Lo que hizo Hugo para contestar un mensaje del hilo: los pasos en orden y
 * las páginas que le trajeron las búsquedas o que leyó, que son las únicas
 * que puede citar.
 */
export type TrabajoMensaje = {
  pasos: PasoHugo[];
  paginas: { url: string; titulo: string | null }[];
};

/** Un dato que Hugo encontró en internet al contestar, con la página de donde sale. */
export type HallazgoHilo = { dato: string; url: string };

/**
 * Un mensaje del hilo sobre una idea ya propuesta: lo que escribió el equipo y
 * lo que contestó Hugo. Si Hugo entendió un cambio concreto, `ajuste` trae la
 * instrucción con que lanzó la nueva versión. Si el cambio era de redacción,
 * `edicion` trae lo que cambió en el perfil de esta misma versión, y
 * `deshecha`, si el equipo devolvió esos campos a su texto anterior.
 */
export type MensajeIdea = {
  id: string;
  de: "equipo" | "hugo";
  texto: string;
  /** Fecha ISO. */
  en: string;
  /** Quién escribió, si fue el equipo. */
  autor: string | null;
  /** En una respuesta de Hugo, el mensaje del equipo que contesta. */
  respondeA?: string | null;
  ajuste: string | null;
  /** Campos del perfil que Hugo reescribió con este mensaje. */
  edicion?: CambioPerfil[];
  /** El equipo deshizo los cambios de `edicion`: cuándo (fecha ISO) y quién. */
  deshecha?: { en: string; por: string };
  /** Respuestas que Hugo sugiere para seguir la conversación con un clic. */
  opciones?: OpcionHilo[];
  /** Lo que buscó y leyó Hugo para contestar. Sin esto, contestó con lo que ya tenía. */
  trabajo?: TrabajoMensaje;
  /** Datos nuevos que encontró en internet. También quedan en el informe de la investigación. */
  hallazgos?: HallazgoHilo[];
  /**
   * Hugo pasó la ficha por el validador al contestar. `dictamen` reemplaza el
   * de la ideación y `cambiosRevisados` dice cuántos cambios de `edicion` ya
   * estaban hechos cuando se validó: los siguientes no los revisó.
   */
  validacion?: { dictamen: ValidacionIdea; cambiosRevisados: number };
  /** Hugo no pudo responder. */
  error?: boolean;
};

/**
 * Una corrida del agente de ideación sobre un proyecto en ideación: investiga
 * en internet y en lo que se haya subido, propone el perfil de la idea y el
 * validador lo revisa antes de que una persona lo apruebe.
 */
export const ideaciones = pgTable(
  "ideaciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    estado: estadoIdeacion("estado").notNull().default("pendiente"),
    /** Ideación anterior que se ajusta con las indicaciones. Null en la primera. */
    basadaEn: uuid("basada_en").references((): AnyPgColumn => ideaciones.id, { onDelete: "set null" }),
    /**
     * Hilo donde se lanzó la corrida: ahí se ven su trabajo, sus preguntas y su
     * resultado. Null si se borró el hilo (se muestra en el principal).
     */
    hiloId: uuid("hilo_id").references((): AnyPgColumn => hilos.id, { onDelete: "set null" }),
    /** De dónde sale: pedido del equipo, ajustes de la revisión o ajuste lanzado desde el hilo. */
    origen: origenIdeacion("origen").notNull().default("equipo"),
    /** Qué pidió la persona al lanzar la ideación o al pedir ajustes. */
    indicaciones: text("indicaciones"),
    modelo: text("modelo"),
    /** Informe de la búsqueda en internet. Null si no se buscó (worker local). */
    investigacion: text("investigacion"),
    /** Preguntas que hizo Hugo en esta corrida antes de armar el perfil. Null si no preguntó. */
    preguntas: jsonb("preguntas").$type<PreguntaIdea[]>(),
    /**
     * Decisiones del equipo: las de esta corrida y las heredadas de la idea en
     * que se basa. Hugo y el validador las tratan como parte de la ficha.
     */
    respuestas: jsonb("respuestas").$type<RespuestaIdea[]>().notNull().default(sql`'[]'::jsonb`),
    perfil: jsonb("perfil").$type<PerfilIdea>(),
    validacion: jsonb("validacion").$type<ValidacionIdea>(),
    /** La ficha que revisó el validador en `validacion`: dice qué cambió desde entonces. Null en las ideas de antes. */
    perfilValidado: jsonb("perfil_validado").$type<PerfilIdea>(),
    /** Cuentas que hicieron las herramientas al idear y al conversar (ver `CalculoIdea`). */
    calculos: jsonb("calculos").$type<CalculoIdea[]>().notNull().default(sql`'[]'::jsonb`),
    /** Veces que el ideador propuso la idea: la primera y las que el validador devolvió. */
    rondas: integer("rondas").notNull().default(0),
    error: text("error"),
    /** Lo que hizo el agente en esta corrida (ver `EventoIdea`). */
    traza: jsonb("traza").$type<EventoIdea[]>().notNull().default(sql`'[]'::jsonb`),
    /** Documentos del expediente que no cupieron en la llamada y el agente no leyó. */
    documentosOmitidos: jsonb("documentos_omitidos").$type<string[]>().notNull().default(sql`'[]'::jsonb`),

    // Consumo, para calcular el costo por proyecto.
    tokensEntrada: integer("tokens_entrada").notNull().default(0),
    tokensSalida: integer("tokens_salida").notNull().default(0),
    tokensCacheLectura: integer("tokens_cache_lectura").notNull().default(0),
    tokensCacheEscritura: integer("tokens_cache_escritura").notNull().default(0),
    /** Búsquedas en internet que hizo el agente: se cobran aparte de los tokens. */
    busquedasWeb: integer("busquedas_web").notNull().default(0),

    // Revisión humana.
    iniciadaPor: usuario("iniciada_por"),
    revisadaPor: usuario("revisada_por"),
    revisadaEn: timestamp("revisada_en", { withTimezone: true }),
    comentarioRevision: text("comentario_revision"),

    finalizadaEn: timestamp("finalizada_en", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("ideaciones_proyecto_idx").on(t.proyectoId, t.createdAt)],
).enableRLS();

export type Ideacion = typeof ideaciones.$inferSelect;
export type NuevaIdeacion = typeof ideaciones.$inferInsert;
