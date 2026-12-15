import { bigint, boolean, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { categoriaBiblioteca, estadoTexto, faseProyecto, modalidad, opcionVinculacion } from "./enums";

/**
 * Archivos que el equipo sube a la biblioteca desde la app (un concepto del
 * tributarista, un formato nuevo de la ART). Se suman a los del índice del
 * repositorio (`contenido/referencia/indice.json`) y Hugo los consulta igual. El
 * texto lo extrae la función de Inngest `extraer-texto-biblioteca`.
 */
export const documentosBiblioteca = pgTable("documentos_biblioteca", {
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
  subidoPor: usuario("subido_por"),
  ...timestamps,
}).enableRLS();

export type DocumentoBiblioteca = typeof documentosBiblioteca.$inferSelect;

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
