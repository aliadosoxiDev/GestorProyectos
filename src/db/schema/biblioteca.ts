import { bigint, boolean, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { categoriaBiblioteca, estadoTexto, faseProyecto, modalidad, opcionVinculacion } from "./enums";

/**
 * Archivos que el equipo sube a la biblioteca desde la app (un concepto del
 * tributarista, un formato nuevo de la ART) o que se sincronizan desde una
 * fuente oficial externa (como la página OXI-R de la ART). Se suman a los del
 * índice del repositorio (`contenido/referencia/indice.json`) y Hugo los
 * consulta igual. El texto lo extrae la función de Inngest
 * `extraer-texto-biblioteca`.
 */
export const documentosBiblioteca = pgTable(
  "documentos_biblioteca",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Id con que lo ven el modelo y la URL, sacado del título. No cambia al renombrar. */
    slug: text("slug").notNull().unique(),
    titulo: text("titulo").notNull(),
    /** Para qué sirve. Hugo lo lee en el índice para decidir cuándo consultarlo. */
    descripcion: text("descripcion").notNull(),
    categoria: categoriaBiblioteca("categoria").notNull(),
    version: text("version"),
    /**
     * Código BPIN del proyecto, en los proyectos aprobados y las observaciones
     * de los ministerios: deja ver de qué proyecto sale lo que Hugo aprende.
     */
    bpin: text("bpin"),
    /**
     * Nombre corto del proyecto del que sale el archivo, en los proyectos de la
     * firma, los aprobados y las observaciones. La biblioteca agrupa por él los
     * archivos de un mismo proyecto en una subcarpeta.
     */
    proyecto: text("proyecto"),
    /**
     * True mientras nadie ha confirmado la categoría, el título y el alcance: el
     * archivo nace así y queda así si Hugo no lo pudo clasificar (escaneado,
     * formato que no lee, clasificación fallida). Lo apagan Hugo al ubicarlo o
     * el equipo al editarlo.
     */
    ubicacionPendiente: boolean("ubicacion_pendiente").notNull().default(false),
    /** Null: aplica a todas. */
    modalidades: modalidad("modalidades").array(),
    opciones: opcionVinculacion("opciones").array(),
    fases: faseProyecto("fases").array(),
    /** Nombre del archivo original. */
    archivo: text("archivo").notNull(),
    /** Ruta en Storage: `referencia/app/<uuid>-<nombre>`. */
    storagePath: text("storage_path").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    tamanoBytes: bigint("tamano_bytes", { mode: "number" }).notNull(),
    /** Null mientras no se ha extraído el texto. */
    estado: estadoTexto("estado"),
    /** Versión del extractor que lo produjo (`VERSION_EXTRACCION`). */
    versionExtraccion: integer("version_extraccion"),
    paginas: integer("paginas").notNull().default(0),
    texto: text("texto"),
    /** Estimados con 3 caracteres por token, como el índice del repositorio. */
    tokens: integer("tokens").notNull().default(0),
    sha256: text("sha256"),
    /**
     * Identificador de la fuente oficial si el documento se sincroniza
     * automáticamente (por ejemplo `art-oxi-r`). Null en archivos subidos a mano.
     */
    fuenteExterna: text("fuente_externa"),
    /** URL directa del archivo en la fuente oficial. */
    origenUrl: text("origen_url"),
    /** Identificador estable de la entidad en el CMS de origen (`data-entity-uuid`). */
    origenEntidadId: text("origen_entidad_id"),
    /** ETag devuelto por la fuente en la última descarga. */
    origenEtag: text("origen_etag"),
    /** Encabezado Last-Modified devuelto por la fuente en la última descarga. */
    origenLastModified: text("origen_last_modified"),
    /** Última vez que se descargó una versión nueva o actualizada del archivo. */
    sincronizadoEn: timestamp("sincronizado_en", { withTimezone: true }),
    /** Última vez que se comprobó que el archivo sigue vigente en la fuente. */
    verificadoEn: timestamp("verificado_en", { withTimezone: true }),
    /** True si el enlace desapareció de la página oficial; se conserva como respaldo. */
    retiradoDeFuente: boolean("retirado_de_fuente").notNull().default(false),
    subidoPor: usuario("subido_por"),
    ...timestamps,
  },
  (t) => [index("documentos_biblioteca_fuente_externa_idx").on(t.fuenteExterna)],
).enableRLS();

export type DocumentoBiblioteca = typeof documentosBiblioteca.$inferSelect;

/**
 * Estado de la última sincronización de una fuente oficial externa (como los
 * anexos OXI-R publicados por la ART).
 */
export const sincronizacionesBiblioteca = pgTable("sincronizaciones_biblioteca", {
  fuente: text("fuente").primaryKey(),
  urlPagina: text("url_pagina").notNull(),
  /** `inactiva` | `en_curso` | `ok` | `error`. */
  estado: text("estado").notNull().default("inactiva"),
  ultimaVerificacionEn: timestamp("ultima_verificacion_en", { withTimezone: true }),
  ultimoCambioEn: timestamp("ultimo_cambio_en", { withTimezone: true }),
  totalDocumentos: integer("total_documentos").notNull().default(0),
  nuevosUltimoCiclo: integer("nuevos_ultimo_ciclo").notNull().default(0),
  actualizadosUltimoCiclo: integer("actualizados_ultimo_ciclo").notNull().default(0),
  error: text("error"),
  ...timestamps,
}).enableRLS();

export type SincronizacionBiblioteca = typeof sincronizacionesBiblioteca.$inferSelect;

/**
 * Carpetas de proyecto creadas a mano en las categorías de proyectos, para
 * tenerlas antes de subir el primer archivo. Las que nombran los archivos en
 * `documentosBiblioteca.proyecto` se muestran igual, existan aquí o no.
 */
export const carpetasBiblioteca = pgTable(
  "carpetas_biblioteca",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoria: categoriaBiblioteca("categoria").notNull(),
    nombre: text("nombre").notNull(),
    creadoPor: usuario("creado_por"),
    ...timestamps,
  },
  (t) => [uniqueIndex("carpetas_biblioteca_categoria_nombre_idx").on(t.categoria, t.nombre)],
).enableRLS();
