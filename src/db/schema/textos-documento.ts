import { integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";
import { documentos } from "./documentos";
import { estadoTexto } from "./enums";

/**
 * Texto extraído de cada documento del expediente. Lo guarda la función de
 * Inngest `extraer-texto` al subir el archivo, o la primera llamada a la IA
 * que lo necesite si aún no está. Va aparte de `documentos` para que listar
 * el expediente no cargue megas de texto.
 */
export const textosDocumento = pgTable("textos_documento", {
  documentoId: uuid("documento_id")
    .primaryKey()
    .references(() => documentos.id, { onDelete: "cascade" }),
  /** Versión del extractor que lo produjo (`VERSION_EXTRACCION`). Si es vieja, se vuelve a extraer. */
  version: integer("version").notNull(),
  estado: estadoTexto("estado").notNull(),
  /** Páginas de un PDF. 0 en otros formatos. */
  paginas: integer("paginas").notNull().default(0),
  /** Lo que se manda al modelo como texto (resumen en un CSV). Null si no hay texto. */
  texto: text("texto"),
  /**
   * SHA-256 del archivo, en hexadecimal. Reconoce los documentos de la
   * biblioteca de referencia subidos al expediente. Null en textos de versiones
   * anteriores del extractor.
   */
  sha256: text("sha256"),
  ...timestamps,
}).enableRLS();

export type TextoDocumento = typeof textosDocumento.$inferSelect;
