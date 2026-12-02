import { bigint, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { proyectos } from "./proyectos";

/** Documentos del expediente de un proyecto (diagnóstico, soportes, certificados...). */
export const documentos = pgTable(
  "documentos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    nombre: text("nombre").notNull(),
    /** Ruta en Supabase Storage: `<proyectoId>/<uuid>-<nombre>` */
    storagePath: text("storage_path").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    tamanoBytes: bigint("tamano_bytes", { mode: "number" }).notNull(),
    subidoPor: usuario("subido_por"),
    ...timestamps,
  },
  (t) => [index("documentos_proyecto_idx").on(t.proyectoId)],
).enableRLS();

export type Documento = typeof documentos.$inferSelect;
