import { integer, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";
import { versionesDocumento } from "./documentos";
import { estadoTexto } from "./enums";

export type FichaDocumento = {
  categoria: string;
  resumen: string;
  municipios: string[];
  modelo: string;
  muestra: boolean;
};

/**
 * Texto extraído de cada versión de un documento del expediente. Lo guarda la
 * función de Inngest `extraer-texto` al subir el archivo, o la primera llamada
 * a la IA que lo necesite si aún no está. Va aparte de las versiones para que
 * listar el expediente no cargue megas de texto.
 */
export const textosDocumento = pgTable("textos_documento", {
  versionId: uuid("version_id")
    .primaryKey()
    .references(() => versionesDocumento.id, { onDelete: "cascade" }),
  /** Versión del extractor que lo produjo (`VERSION_EXTRACCION`). Si es vieja, se vuelve a extraer. */
  version: integer("version").notNull(),
  estado: estadoTexto("estado").notNull(),
  /** Páginas de un PDF. 0 en otros formatos. */
  paginas: integer("paginas").notNull().default(0),
  /** Lo que se manda al modelo como texto (resumen en un CSV). Null si no hay texto. */
  texto: text("texto"),
  /** Clasificación orientativa por versión. Nunca sustituye al soporte. */
  ficha: jsonb("ficha").$type<FichaDocumento>(),
  ...timestamps,
}).enableRLS();

export type TextoDocumento = typeof textosDocumento.$inferSelect;
