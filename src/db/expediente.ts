import "server-only";
import { and, asc, eq, isNull, sql, type AnyColumn } from "drizzle-orm";
import { db } from "./index";
import { certificados, documentos, formatosLlenados, planesCertificados, type EstadoTexto, type FichaDocumento, type OrigenDocumento } from "./schema";

/**
 * Consultas del expediente vigente que comparten las features: el expediente
 * lo leen el chat, la evaluación y los agentes de cada fase, y sus módulos de
 * `data/` solo pueden importar de `src/db`. Cada documento sale con su versión
 * actual aplanada (los campos del archivo están en la versión) y sin los
 * documentos eliminados.
 */

/** Un documento vigente del expediente, con el archivo de su versión actual. */
export type DocumentoExpediente = {
  id: string;
  nombre: string;
  origen: OrigenDocumento;
  ficha?: FichaDocumento | null;
  estadoTexto?: EstadoTexto;
  /** Cuándo entró el documento al expediente. */
  createdAt: Date;
  versionId: string;
  /** Número de la versión actual (1, 2, 3…). */
  numero: number;
  /** Cuándo se creó la versión actual: si se reemplazó, es posterior a `createdAt`. */
  versionCreadaEn: Date;
  storagePath: string;
  mimeType: string;
  tamanoBytes: number;
  sha256: string | null;
  /**
   * Si el archivo es un documento de la biblioteca de referencia (mismo
   * SHA-256), cómo se nombra: título y versión. Null si es un soporte propio.
   */
  referencia: string | null;
  /** La versión actual la escribió Hugo (un certificado, una solicitud de cotización, un formato): no es una fuente original. */
  deHugo?: boolean;
};

/**
 * Si la versión la escribió Hugo: está en un documento de Certificados o de
 * Formatos y no la subió nadie. Cuando alguien la reemplaza por la firmada,
 * la versión nueva tiene autor y pasa a ser un soporte más. La que entrega
 * Claude también tiene autor, quien lo conectó, y tampoco respalda nada: se
 * reconoce porque es la que el certificado tiene como generada.
 */
export function escritaPorHugo(documentoId: AnyColumn, creadaPor: AnyColumn, versionId: AnyColumn) {
  return sql<boolean>`(exists (select 1 from ${certificados} c where c.documento_id = ${documentoId} and c.version_generada_id = ${versionId}) or ${creadaPor} is null and (
    exists (select 1 from ${certificados} c where c.documento_id = ${documentoId})
    or exists (select 1 from ${formatosLlenados} f where f.documento_id = ${documentoId})
    or exists (select 1 from ${planesCertificados} p where p.anexo_documento_id = ${documentoId})
  ))`;
}

/**
 * Nombre del documento de referencia que es el mismo archivo, o null. Solo
 * cuentan los que sincroniza la ART o lee algún agente: un archivo que el
 * equipo subió solo para Hugo (un proyecto propio, una observación) es un
 * soporte más si aparece en un expediente. Igual que `nombreReferencia`.
 */
export function referenciaDeHuella(sha256: AnyColumn) {
  return sql<string | null>`(
    select b.titulo || coalesce(', versión ' || b.version, '')
    from documentos_biblioteca b
    where b.sha256 = ${sha256}
      and (b.fuente_externa is not null or b.usos && array['evaluador', 'formulador', 'ideador']::uso_referencia[])
    order by b.created_at
    limit 1
  )`;
}

/** Texto extraído de la versión, o null si aún no se extrae. */
export type TextoGuardado = {
  ficha?: FichaDocumento | null;
  version: number;
  estado: EstadoTexto;
  paginas: number;
  texto: string | null;
  /** La huella del texto (`huellaTexto`), calculada por Postgres. */
  huella?: string | null;
  /** La `VERSION_INDICE` con que está en `fragmentos_documento`, o null si no está indexado. */
  indice?: number | null;
  /** Largo del texto en caracteres, calculado por Postgres. */
  caracteres?: number | null;
  /** Cómo empieza el texto, solo si no hay ficha: el inventario lo muestra en vez del resumen. */
  inicio?: string | null;
  /** Solo para planear lotes. Los caracteres fuera del plano básico ocupan dos unidades en JS. */
  longitudUtf16?: number | null;
};

/** Lo guardado de una versión sin el texto: lo que un turno necesita para decidir qué leer. */
export type MetadatosTexto = Omit<TextoGuardado, "texto">;

/** Un documento vigente con los metadatos de su texto, sin el texto. */
export type DocumentoExpedienteConMetadatos = DocumentoExpediente & { texto: MetadatosTexto | null };

export type DocumentoExpedienteConTexto = DocumentoExpediente & { texto: TextoGuardado | null };

const COLUMNAS_DOCUMENTO = { id: true, nombre: true, origen: true, createdAt: true } as const;
const COLUMNAS_VERSION = { id: true, numero: true, createdAt: true, storagePath: true, mimeType: true, tamanoBytes: true, sha256: true } as const;
const COLUMNAS_METADATOS = { ficha: true, version: true, estado: true, paginas: true, huella: true, indice: true, caracteres: true } as const;
const COLUMNAS_TEXTO = { ...COLUMNAS_METADATOS, texto: true } as const;

/** Caracteres del comienzo del texto que se traen de un documento sin ficha. */
const LARGO_INICIO = 600;

/** Documentos vigentes del proyecto. El id desempata: el orden fija lo que lee el modelo y las huellas. */
const vigentes = (proyectoId: string) => and(eq(documentos.proyectoId, proyectoId), isNull(documentos.eliminadoEn));
const orden = [asc(documentos.createdAt), asc(documentos.id)];

type VersionLeida = {
  id: string;
  numero: number;
  createdAt: Date;
  storagePath: string;
  mimeType: string;
  tamanoBytes: number;
  sha256: string | null;
  referencia: string | null;
  deHugo: boolean;
};

const EXTRAS_VERSION = {
  extras: (t: { id: AnyColumn; sha256: AnyColumn; documentoId: AnyColumn; creadaPor: AnyColumn }) => ({
    referencia: referenciaDeHuella(t.sha256).as("referencia"),
    deHugo: escritaPorHugo(t.documentoId, t.creadaPor, t.id).as("de_hugo"),
  }),
} as const;

function aplanar(
  doc: { id: string; nombre: string; origen: OrigenDocumento; createdAt: Date },
  version: VersionLeida,
): DocumentoExpediente {
  const { id: versionId, createdAt: versionCreadaEn, ...archivo } = version;
  return { ...doc, versionId, versionCreadaEn, ...archivo };
}

/** El expediente vigente sin el texto extraído: para listarlo y abrirlo en el visor. */
export async function expedienteVigente(proyectoId: string): Promise<DocumentoExpediente[]> {
  const filas = await db.query.documentos.findMany({
    where: vigentes(proyectoId),
    orderBy: orden,
    columns: COLUMNAS_DOCUMENTO,
    with: { versionActual: { columns: COLUMNAS_VERSION, ...EXTRAS_VERSION, with: { texto: { columns: { ficha: true, estado: true } } } } },
  });
  // Un documento sin versión es uno que se está creando: aún no es del expediente.
  return filas.flatMap(({ versionActual, ...doc }) => {
    if (!versionActual) return [];
    const { texto, ...version } = versionActual;
    return [{ ...aplanar(doc, version), ficha: texto?.ficha, estadoTexto: texto?.estado }];
  });
}

/** El expediente vigente con el texto que tenga guardado cada versión actual: lo que leen los agentes. */
export async function expedienteConTexto(proyectoId: string): Promise<DocumentoExpedienteConTexto[]> {
  const filas = await db.query.documentos.findMany({
    where: vigentes(proyectoId),
    orderBy: orden,
    columns: COLUMNAS_DOCUMENTO,
    with: { versionActual: { columns: COLUMNAS_VERSION, ...EXTRAS_VERSION, with: { texto: { columns: COLUMNAS_TEXTO } } } },
  });
  return filas.flatMap(({ versionActual, ...doc }) => {
    if (!versionActual) return [];
    const { texto, ...version } = versionActual;
    return [{ ...aplanar(doc, version), texto: texto ?? null }];
  });
}

/**
 * El expediente vigente con los metadatos del texto (estado, versión del
 * extractor, ficha o comienzo, huella, largo e índice) y sin el texto: lo que carga un
 * turno del chat o de un agente de fase. El texto se lee después, por
 * tramos o por documento, con lo que piden las herramientas. `conInicio` trae
 * el comienzo de los que no tienen ficha, para el inventario.
 */
export async function expedienteConMetadatos(
  proyectoId: string,
  { medirUtf16 = false, conInicio = true }: { medirUtf16?: boolean; conInicio?: boolean } = {},
): Promise<DocumentoExpedienteConMetadatos[]> {
  const filas = await db.query.documentos.findMany({
    where: vigentes(proyectoId),
    orderBy: orden,
    columns: COLUMNAS_DOCUMENTO,
    with: { versionActual: { columns: COLUMNAS_VERSION, ...EXTRAS_VERSION, with: { texto: {
      columns: COLUMNAS_METADATOS,
      extras: (t) => ({
        inicio: (conInicio
          ? sql<string | null>`case when ${t.ficha} is null then left(${t.texto}, ${sql.raw(String(LARGO_INICIO))}) end`
          : sql<string | null>`null::text`).as("inicio"),
        longitudUtf16: (medirUtf16
          ? sql<number | null>`${t.caracteres} + regexp_count(${t.texto}, '[\u{10000}-\u{10ffff}]')`
          : sql<number | null>`null::int`).as("longitud_utf16"),
      }),
    } } } },
  });
  return filas.flatMap(({ versionActual, ...doc }): DocumentoExpedienteConMetadatos[] => {
    if (!versionActual) return [];
    const { texto, ...version } = versionActual;
    if (!texto) return [{ ...aplanar(doc, version), texto: null }];
    // Solo sale lo que se pidió: la evaluación compara estos metadatos tal cual.
    const { inicio, longitudUtf16, ...metadatos } = texto;
    return [{
      ...aplanar(doc, version),
      texto: { ...metadatos, ...(conInicio && { inicio }), ...(medirUtf16 && { longitudUtf16 }) },
    }];
  });
}
