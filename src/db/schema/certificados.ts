import { sql } from "drizzle-orm";
import { integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";
import { documentos } from "./documentos";
import { estadoCertificado } from "./enums";
import { proyectos } from "./proyectos";

/** Una tabla dentro de un certificado: encabezado y filas de texto. */
export type TablaCertificado = { columnas: string[]; filas: string[][] };

/** Un numeral del certificado ("PRIMERO. Ámbito territorial."), con su texto, tabla y viñetas. */
export type NumeralCertificado = {
  titulo: string;
  parrafos: string[];
  tabla: TablaCertificado | null;
  /** Párrafos que van después de la tabla. */
  notas: string[];
  vinetas: string[];
};

/** Columna del anexo: el título con que sale y el encabezado de la hoja de donde se copia. */
export type ColumnaAnexo = { titulo: string; origen: string };

/**
 * De dónde sale el anexo en Excel de un certificado: una hoja del expediente
 * que el código copia completa, y otra opcional que se le une por una columna
 * clave (p. ej. las coordenadas de cada sede). Hugo solo dice qué copiar.
 */
export type FuenteAnexo = {
  titulo: string;
  documento: string;
  hoja: string | null;
  columnas: ColumnaAnexo[];
  complemento: {
    documento: string;
    hoja: string | null;
    /** Encabezados de la hoja principal y del complemento con que se unen las filas, en el mismo orden. */
    clave: string[];
    claveComplemento: string[];
    columnas: ColumnaAnexo[];
  } | null;
  /** Columna vacía al final para que la entidad la diligencie. */
  columnaParaLaEntidad: string | null;
};

/**
 * Lo que Hugo redacta de un certificado. El código lo convierte en Word: los
 * textos entre corchetes salen resaltados para que la entidad los complete.
 */
export type CertificadoRedactado = {
  membrete: string;
  lugarYFecha: string;
  destinatario: string[];
  referencia: string | null;
  quienCertifica: string;
  verbo: string;
  /** Si el verbo ("CERTIFICO") va después de la ficha del proyecto, como en una carta. */
  verboDespuesDeFicha: boolean;
  introduccion: string[];
  ficha: { dato: string; detalle: string }[];
  numerales: NumeralCertificado[];
  cierre: string[];
  firma: { nombre: string; cargo: string; entidad: string };
  /** Lo que la entidad debe revisar antes de firmar. Va en un recuadro que se borra. */
  notaParaLaEntidad: string;
  anexo: FuenteAnexo | null;
};

/**
 * Un certificado de la entidad territorial que Hugo redacta con lo que hay en
 * el expediente del proyecto, sin depender de la etapa. Una fila por tipo y
 * proyecto: volver a redactarlo deja el documento nuevo como versión siguiente.
 */
export const certificados = pgTable(
  "certificados",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    /** Tipo de certificado (ver `features/certificados/domain/catalogo.ts`). */
    tipo: text("tipo").notNull(),
    estado: estadoCertificado("estado").notNull().default("pendiente"),
    /** Lo que el equipo le pidió a Hugo al lanzarlo (nombre oficial del proyecto, datos de la entidad). */
    indicaciones: text("indicaciones"),
    /** El Word que quedó en el expediente. Null si aún no termina o alguien lo quitó. */
    documentoId: uuid("documento_id").references(() => documentos.id, { onDelete: "set null" }),
    /** El anexo en Excel, si el certificado lleva uno. */
    anexoDocumentoId: uuid("anexo_documento_id").references(() => documentos.id, { onDelete: "set null" }),
    contenido: jsonb("contenido").$type<CertificadoRedactado>(),
    /** Lo que quedó entre corchetes o la entidad debe conseguir. Vacío: el certificado quedó completo. */
    pendientes: jsonb("pendientes").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /** Documentos del expediente que Hugo leyó para redactarlo. */
    fuentes: jsonb("fuentes").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    error: text("error"),
    modelo: text("modelo"),
    tokensEntrada: integer("tokens_entrada").notNull().default(0),
    tokensSalida: integer("tokens_salida").notNull().default(0),
    finalizadoEn: timestamp("finalizado_en", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("certificados_proyecto_tipo_idx").on(t.proyectoId, t.tipo)],
).enableRLS();

export type Certificado = typeof certificados.$inferSelect;
