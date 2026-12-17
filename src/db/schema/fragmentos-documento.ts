import { customType, index, integer, pgTable, primaryKey, smallint, text, uuid } from "drizzle-orm/pg-core";
import { textosDocumento } from "./textos-documento";

/** El tipo `tsvector` de Postgres. Se escribe con `to_tsvector('simple', …)`. */
const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/**
 * Los fragmentos del texto de cada versión, para buscar en el expediente sin
 * cargar su texto en la función. Los arma `fragmentosParaIndice`
 * (`src/lib/ai/recuperacion.ts`): ventanas de 1.200 caracteres con 200 de
 * solapamiento que no cruzan páginas. Se borran con el texto.
 */
export const fragmentosDocumento = pgTable(
  "fragmentos_documento",
  {
    versionId: uuid("version_id")
      .notNull()
      .references(() => textosDocumento.versionId, { onDelete: "cascade" }),
    /** Posición del fragmento en el texto: 0, 1, 2… */
    orden: integer("orden").notNull(),
    /** Dónde empieza en `textos_documento.texto`: lo que recibe `leerExpediente`. */
    desde: integer("desde").notNull(),
    /** Página de la marca `[Página N]` que lo precede. Null si el texto no tiene páginas. */
    pagina: integer("pagina"),
    texto: text("texto").notNull(),
    /**
     * `claveFragmento` del texto: dos fragmentos con la misma clave dicen lo
     * mismo y cuentan una vez en las estadísticas de BM25, como en memoria.
     */
    clave: text("clave").notNull(),
    /** Los términos de BM25 en orden: sin tildes, sin palabras vacías y con plurales simples. */
    terminos: tsvector("terminos").notNull(),
    /** Los grupos de conceptos presentes, para el peso menor de un sinónimo. */
    temas: smallint("temas").array().notNull(),
    /** Cuántos términos tiene, para la normalización por largo de BM25. */
    largo: integer("largo").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.versionId, t.orden] }),
    index("fragmentos_documento_terminos_idx").using("gin", t.terminos),
    index("fragmentos_documento_temas_idx").using("gin", t.temas),
  ],
).enableRLS();
