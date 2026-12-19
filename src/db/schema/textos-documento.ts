import { integer, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";
import { versionesDocumento } from "./documentos";
import { estadoTexto } from "./enums";

export type SugerenciaMga = {
  clave: string;
  nombre: string;
  cantidad: number;
  unidad: string | null;
  anio: number | null;
  orden: number;
  pagina: number | null;
  fragmento: string;
};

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
  sugerenciasMga: jsonb("sugerencias_mga").$type<SugerenciaMga[]>(),
  ficha: jsonb("ficha").$type<FichaDocumento>(),
  /**
   * Los 16 primeros hexadecimales del SHA-256 del texto, como `huellaTexto`.
   * Lo calcula Postgres al guardar: valida una lectura por tramos sin cargar el texto.
   */
  huella: text("huella"),
  /** Largo del texto en caracteres, para el inventario y para decidir si el expediente es grande sin cargar el texto. */
  caracteres: integer("caracteres"),
  /**
   * Versión del fragmentado (`VERSION_INDICE`) con que se llenó
   * `fragmentos_documento`. Null si el texto aún no está indexado o cambió.
   */
  indice: integer("indice"),
  ...timestamps,
}).enableRLS();

export type TextoDocumento = typeof textosDocumento.$inferSelect;
