import { sql } from "drizzle-orm";
import { boolean, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";
import { documentos } from "./documentos";
import { estadoCertificado } from "./enums";
import { proyectos } from "./proyectos";

export type DatoMaestro = {
  campo: string;
  valor: string;
  fuente: string;
  ubicacion: string;
  versionId: string | null;
};

export type PropuestaCertificado = { tipo: string; ambito: string; motivo: string };

/** De dónde sale un dato de cada sede, predio o activo del anexo que está en otro libro del expediente. */
export type FuenteCruce = {
  /** Cómo se llama el dato, p. ej. "Otra intervención". */
  titulo: string;
  /**
   * `financiacion`: otra fuente u obra en ese activo. `existente`: bienes que ya
   * tiene. `entrega`: lo que recibe de este proyecto.
   */
  clase: "financiacion" | "existente" | "entrega" | "otro";
  documento: string;
  hoja: string | null;
  /** Títulos de las columnas del anexo que identifican la fila: un código, o el municipio y el nombre. */
  claveAnexo: string[];
  /** Los encabezados equivalentes en ese libro, en el mismo orden. */
  clave: string[];
  /** Encabezado del dato. */
  columna: string;
};

/** Cómo se llama cada fila del anexo: sede, predio, tramo o activo. */
export type UnidadAnexo = { uno: string; varios: string; femenino: boolean };

/** Lo que dio un cruce, contado por el código. Las filas se vuelven a leer del libro al redactar. */
export type CruceActivos = {
  fuente: FuenteCruce;
  /** Por código es seguro. Por nombre hay que comprobar que sea el mismo activo. */
  por: "codigo" | "nombre";
  unidad: UnidadAnexo;
  /** Filas del anexo. */
  activos: number;
  /** Las que tienen el dato. "0", "no" o vacío no cuentan. */
  conDato: number;
  /** Las que no están en ese libro. */
  sinFila: number;
  /** Las que no se cruzaron porque su nombre se repite. */
  dudosos: number;
  /** Filas de ese libro que no son del anexo. */
  ajenas: number;
  /** Null si el dato no es una cifra. */
  suma: number | null;
  /** Los valores más repetidos, si no es una cifra. */
  valores: { valor: string; activos: number }[];
  porMunicipio: { municipio: string; activos: number; conDato: number; suma: number | null }[];
};

/**
 * Lo que falta en un documento, según quién lo resuelve. `firma`: algo que el
 * expediente contradice o no sostiene y no se debe firmar así. `equipo`: lo
 * decide o consigue quien estructura. `entidad`: lo completa quien firma.
 */
export type PendienteCertificado = { texto: string; clase: "firma" | "equipo" | "entidad" };

export type FichaMaestra = {
  /** Lo que falta o se contradice en todo el proyecto. Va una vez, no en cada documento. */
  pendientes?: string[];
  /** Lo que otros libros dicen de los activos del anexo. Falta en las propuestas de antes. */
  cruces?: CruceActivos[];
  huellaInterna?: string;
  seleccion?: {
    propuestas: PropuestaCertificado[];
    aprobadas?: PropuestaCertificado[];
    exclusiones?: string;
  };
  datos: DatoMaestro[];
  filasAnexo: number | null;
  /** Qué filas del libro entraron al anexo, si no entraron todas. */
  filtroAnexo?: string;
  versionAnexo?: string | null;
  /** Todas las versiones del expediente al planificar. */
  versiones: string[];
  /** Las versiones que sostienen la ficha y el anexo: si una cambia, hay que volver a planificar. */
  fuentes?: string[];
  control?: { municipios: string[]; errores: string[]; departamental: boolean };
};

export type RevisionPaquete = {
  clave: string;
  hallazgos: string[];
  bloqueos?: string[];
  error: boolean;
};

/** Una tabla dentro de un certificado: encabezado y filas de texto. */
export type TablaCertificado = { columnas: string[]; filas: string[][] };

/** Un numeral del certificado ("PRIMERO. Ámbito territorial."), con su texto, tabla y viñetas. */
export type NumeralCertificado = {
  titulo: string;
  /** Si el título es un encabezado de sección en su propia línea, como ELEMENTOS REQUERIDOS en una solicitud de cotización. */
  seccion?: boolean;
  parrafos: string[];
  tabla: TablaCertificado | null;
  /** La tabla que armó el código con `armarTabla` (p. ej. "T2"). Al guardar ya viene calculada en `tabla`. */
  tablaDeDatos?: string | null;
  /** Párrafos que van después de la tabla. */
  notas: string[];
  vinetas: string[];
};

/** Una columna de una tabla que el código arma sobre filas de un Excel: qué valor lleva o qué cuenta. */
export type ColumnaTablaDeDatos = {
  titulo: string;
  /**
   * valor: el de la columna (en una tabla agrupada, el de la primera fila del grupo). numero: consecutivo.
   * contar: filas. contarSi: filas cuya columna está en valores, con "(con dato)" para las que traen algo distinto de cero. sumar: suma de la columna.
   * distintos: valores distintos de la columna. vacia: celda para que la entidad la llene.
   */
  tipo: "valor" | "numero" | "contar" | "contarSi" | "sumar" | "distintos" | "vacia";
  columna: string | null;
  valores: string[] | null;
};

/**
 * Una tabla del certificado que el código arma con las filas del anexo del
 * proyecto o de otro libro del expediente: así las cifras cuadran con la
 * fuente y Hugo no copia cientos de filas a mano. En los filtros, `{ambito}`
 * se cambia por el municipio o el grupo del documento.
 */
export type TablaDeDatos = {
  /** Null: el anexo del proyecto. Si no, un libro del expediente. */
  origen: { documento: string; hoja: string | null } | null;
  filtro: { columna: string; valores: string[] }[];
  /** Columnas de la fuente por las que se agrupa. Vacío: una fila por cada fila de la fuente. */
  agruparPor: string[];
  /** Columnas de la fuente por las que se ordenan las filas. */
  ordenarPor: string[];
  columnas: ColumnaTablaDeDatos[];
  total: boolean;
};

/** Una firma del documento. Dos van lado a lado (p. ej. planeación municipal y la autoridad étnica). */
export type FirmaCertificado = { nombre: string; cargo: string; entidad: string };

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
  /** Solo entran las filas que cumplen todos. Falta o vacío: entran todas. La columna va por su título en el anexo o su encabezado en la hoja. */
  filtro?: { columna: string; valores: string[] }[];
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
  erroresTablas?: string[];
  membrete: string;
  /** Título arriba del documento, p. ej. SOLICITUD DE COTIZACIÓN. Vacío en un certificado. */
  titulo?: string;
  lugarYFecha: string;
  destinatario: string[];
  /** Línea de referencia o asunto de una carta, con su etiqueta. */
  referencia: { etiqueta: string; texto: string } | null;
  quienCertifica: string;
  verbo: string;
  /** Si el verbo ("CERTIFICO") va después de la ficha del proyecto, como en una carta. */
  verboDespuesDeFicha: boolean;
  introduccion: string[];
  ficha: { dato: string; detalle: string }[];
  numerales: NumeralCertificado[];
  cierre: string[];
  firmas: FirmaCertificado[];
  /** Secciones que van después de la firma, como las especificaciones de una solicitud de cotización. */
  despuesDeFirma?: NumeralCertificado[];
  /** Lo que la entidad debe revisar antes de firmar. Va en un recuadro que se borra. */
  notaParaLaEntidad: string;
  /** Las tablas que el código armó con los datos, por su ID. */
  tablas?: Record<string, TablaDeDatos>;
};

/**
 * Lo que Hugo propuso para el paquete del proyecto antes de redactar: el
 * anexo compartido (la relación de activos o sedes) y por qué propone cada
 * documento que depende del expediente.
 */
export const planesCertificados = pgTable(
  "planes_certificados",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    estado: estadoCertificado("estado").notNull().default("pendiente"),
    /** Lo que el equipo le pidió a Hugo al lanzar el paquete. */
    indicaciones: text("indicaciones"),
    /** Los datos comunes del paquete con su fuente, y las versiones del expediente que los sostienen. */
    fichaMaestra: jsonb("ficha_maestra").$type<FichaMaestra>(),
    /** La revisión cruzada de los Word activos, ligada a sus versiones. */
    revision: jsonb("revision").$type<RevisionPaquete>(),
    /** De qué libro y columnas sale el anexo compartido. Null si Hugo no lo pudo definir. */
    anexo: jsonb("anexo").$type<FuenteAnexo>(),
    /** El anexo en Excel que quedó en el expediente. */
    anexoDocumentoId: uuid("anexo_documento_id").references(() => documentos.id, { onDelete: "set null" }),
    /** Lo que Hugo le dice al equipo sobre el paquete: qué propone y por qué. */
    resumen: text("resumen"),
    /** Lo que no cuadró al armar el anexo. */
    avisos: jsonb("avisos").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    error: text("error"),
    modelo: text("modelo"),
    tokensEntrada: integer("tokens_entrada").notNull().default(0),
    tokensSalida: integer("tokens_salida").notNull().default(0),
    finalizadoEn: timestamp("finalizado_en", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("planes_certificados_proyecto_idx").on(t.proyectoId)],
).enableRLS();

export type PlanCertificados = typeof planesCertificados.$inferSelect;

/**
 * Un certificado de la entidad territorial que Hugo redacta con lo que hay en
 * el expediente del proyecto, sin depender de la etapa. Una fila por tipo y
 * ámbito (el municipio de un alcalde, el grupo de una cotización): volver a
 * redactarlo deja el documento nuevo como versión siguiente.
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
    /** El municipio, la secretaría o el grupo de ítems del documento. Vacío en los que son uno por proyecto. */
    ambito: text("ambito").notNull().default(""),
    /** Por qué Hugo lo propuso (o el equipo lo agregó). */
    motivo: text("motivo"),
    /** El equipo lo quitó del paquete: no se redacta y Hugo no lo vuelve a proponer. */
    descartado: boolean("descartado").notNull().default(false),
    estado: estadoCertificado("estado").notNull().default("pendiente"),
    /** Lo que el equipo le pidió a Hugo al lanzarlo (nombre oficial del proyecto, datos de la entidad). */
    indicaciones: text("indicaciones"),
    /** El Word que quedó en el expediente. Null si aún no termina o alguien lo quitó. */
    documentoId: uuid("documento_id").references(() => documentos.id, { onDelete: "set null" }),
    versionGeneradaId: uuid("version_generada_id"),
    contenido: jsonb("contenido").$type<CertificadoRedactado>(),
    /** Lo que quedó entre corchetes o la entidad debe conseguir. Vacío: el certificado quedó completo. */
    pendientes: jsonb("pendientes").$type<(string | PendienteCertificado)[]>().notNull().default(sql`'[]'::jsonb`),
    /** Documentos del expediente que Hugo leyó para redactarlo. */
    fuentes: jsonb("fuentes").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    error: text("error"),
    modelo: text("modelo"),
    tokensEntrada: integer("tokens_entrada").notNull().default(0),
    tokensSalida: integer("tokens_salida").notNull().default(0),
    finalizadoEn: timestamp("finalizado_en", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("certificados_proyecto_tipo_ambito_idx").on(t.proyectoId, t.tipo, t.ambito)],
).enableRLS();

export type Certificado = typeof certificados.$inferSelect;
