import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { DocumentoExpedienteConMetadatos } from "@/db/expediente";
import { CARACTERES_POR_LECTURA, lecturaDeParte, leerTramo, type Lectura } from "@/features/referencia/server/consulta-referencia";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { VERSION_INDICE, type TextoConsultable } from "@/lib/ai/recuperacion";
import { descargarDocumento } from "@/lib/storage";
import { normalizarNombre } from "@/features/expediente/domain/organizar-expediente";
import { textosDeVersiones } from "@/features/expediente/data/textos-de-versiones";
import { tramoDeTexto } from "@/features/expediente/data/tramo-de-texto";
import type { VersionIndexada } from "./buscar-fragmentos";
import { indexarVersion } from "@/features/expediente/server/indexar-texto";
import { entradasExpediente } from "./textos-expediente";

/** Un documento del expediente con los metadatos de su texto: lo que un turno carga. El texto se lee aparte. */
export type DocumentoConMetadatos = DocumentoExpedienteConMetadatos;

/** Lo que acompaña el texto de un documento que escribió Hugo. */
export const AVISO_DE_HUGO =
  "Este documento lo escribiste tú con datos de otros. No lo cites como fuente de una cifra o un requisito: busca el documento original y cita ese.";

/** Hasta cuántos candidatos se devuelven cuando un nombre parcial coincide con varios documentos. */
const MAX_CANDIDATOS = 12;

const sinExtension = (nombre: string) => nombre.replace(/\.[a-z0-9]{1,5}$/i, "");

/** Lo que devuelve una lectura del expediente: el tramo leído y el nombre del documento. */
export type LecturaExpediente = { documento: string; aviso?: string } & ReturnType<typeof leerTramo>;

/**
 * Cómo se busca un documento por el nombre que escribió Hugo: exacto, sin
 * mayúsculas ni tildes, sin extensión o por una parte del nombre. Una parte
 * que coincide con varios (una encuesta por municipio) no abre ninguno:
 * devuelve los candidatos para que Hugo elija.
 */
export function documentoPorNombre<D extends { nombre: string }>(
  documentos: readonly D[], nombre: string,
): { doc: D } | { candidatos: string[] } {
  const exacto = documentos.find((d) => d.nombre === nombre.trim());
  if (exacto) return { doc: exacto };
  const buscado = normalizarNombre(nombre);
  for (const igual of [(d: D) => normalizarNombre(d.nombre) === buscado, (d: D) => normalizarNombre(sinExtension(d.nombre)) === buscado]) {
    const iguales = documentos.filter(igual);
    if (iguales.length === 1) return { doc: iguales[0] };
  }
  const parciales = buscado ? documentos.filter((d) => normalizarNombre(d.nombre).includes(buscado)) : [];
  if (parciales.length === 1) return { doc: parciales[0] };
  return { candidatos: parciales.slice(0, MAX_CANDIDATOS).map((d) => d.nombre) };
}

/**
 * Un documento con texto vigente que Hugo puede buscar y leer. `huella` es la
 * de `huellaTexto` y `caracteres` el largo del texto guardado.
 */
export type VersionBuscable = { versionId: string; documento: string; titulo: string; huella: string | null; caracteres: number; deHugo?: boolean };

/** Lo que las herramientas del expediente consultan en un turno. Ver `expedienteBuscable`. */
export type ExpedienteBuscable = {
  buscables: VersionBuscable[];
  sinTexto: string[];
  indexadas?: VersionIndexada[];
  /**
   * Indexa en Postgres los textos que faltan y devuelve todas las versiones
   * indexadas, o null si no pudo. Una sola vez por turno. Solo existe si a
   * `indexadas` le faltan versiones y ninguna de ellas está precargada.
   */
  completarIndice?: () => Promise<VersionIndexada[] | null>;
  /** El texto entero de esas versiones, leído de Postgres una vez por turno. */
  textos: (versiones: readonly VersionBuscable[]) => Promise<TextoConsultable[]>;
  /** Un tramo como `leerTramo`, sin cargar el texto entero si no estaba cargado. Null si ya no tiene texto. */
  leer: (version: VersionBuscable, opciones: { desde: number; max: number }) => Promise<Lectura | null>;
};

/**
 * Lo que Hugo puede buscar y leer: los documentos con texto extraído por la
 * versión vigente del extractor, para que las posiciones coincidan con
 * leerDocumentoExpediente. Las copias de la biblioteca quedan fuera, tienen
 * sus propias herramientas. `sinTexto` nombra los soportes que la búsqueda no
 * ve (texto pendiente, de una versión anterior del extractor o ilegible):
 * justo después de subir cientos de archivos son muchos, y Hugo no debe
 * concluir que algo falta.
 *
 * Solo usa los metadatos: el texto se lee con `textos` (entero, de los
 * documentos que pide una herramienta) o con `leer` (por tramos). `precargados`
 * son los textos que el turno ya tiene, por versión. `indexadas` trae las
 * versiones para buscar en Postgres solo si todas están indexadas con la
 * `VERSION_INDICE` vigente. Si falta alguna (el relleno no terminó o indexar
 * falló), `completarIndice` la indexa en la primera búsqueda. Con textos
 * precargados, o si indexar falla, la búsqueda carga los textos y busca en
 * memoria, y no pierde documentos.
 */
export function expedienteBuscable(
  documentos: readonly DocumentoConMetadatos[],
  precargados: ReadonlyMap<string, string> = new Map(),
): ExpedienteBuscable {
  const buscables: VersionBuscable[] = [];
  const sinTexto: string[] = [];
  const indexadas: VersionIndexada[] = [];
  const porIndexar: VersionBuscable[] = [];
  for (const d of documentos) {
    if (d.referencia) continue;
    if (d.texto && (d.texto.caracteres ?? 0) > 0 && d.texto.version === VERSION_EXTRACCION) {
      const huella = d.texto.huella ?? null;
      const version = { versionId: d.versionId, documento: d.id, titulo: d.nombre, huella, caracteres: d.texto.caracteres ?? 0, ...(d.deHugo && { deHugo: true }) };
      buscables.push(version);
      if (d.texto.indice === VERSION_INDICE && huella) indexadas.push({ versionId: d.versionId, documento: d.id, titulo: d.nombre, huella });
      else porIndexar.push(version);
    } else {
      sinTexto.push(d.nombre);
    }
  }
  const cargados = new Map<string, Promise<string | null>>([...precargados].map(([v, t]) => [v, Promise.resolve(t)]));
  async function textos(versiones: readonly VersionBuscable[]) {
    const faltan = versiones.filter((v) => !cargados.has(v.versionId)).map((v) => v.versionId);
    if (faltan.length) {
      const leidos = textosDeVersiones(faltan).then((filas) => new Map(filas.map((f) => [f.versionId, f.texto])));
      for (const id of faltan) cargados.set(id, leidos.then((m) => m.get(id) ?? null));
    }
    const leidos = await Promise.all(versiones.map(async (v) => ({ v, texto: await cargados.get(v.versionId)! })));
    return leidos.flatMap(({ v, texto }) => (texto ? [{ documento: v.documento, titulo: v.titulo, version: null, texto }] : []));
  }
  async function leer(version: VersionBuscable, { desde, max }: { desde: number; max: number }) {
    const cargado = cargados.get(version.versionId);
    if (cargado) {
      const texto = await cargado;
      return texto ? leerTramo(texto, { desde, max }) : null;
    }
    const parte = await tramoDeTexto(version.versionId, desde, max + 1);
    return parte ? lecturaDeParte(parte, max) : null;
  }
  if (!buscables.length) return { buscables, sinTexto, textos, leer };
  if (!porIndexar.length) return { buscables, sinTexto, indexadas, textos, leer };
  // Con textos precargados (el expediente chico del chat) la búsqueda en memoria no lee nada más.
  if (porIndexar.some((v) => precargados.has(v.versionId))) return { buscables, sinTexto, textos, leer };
  let completado: Promise<VersionIndexada[] | null> | undefined;
  const completarIndice = () => (completado ??= completar(buscables, indexadas, porIndexar));
  return { buscables, sinTexto, completarIndice, textos, leer };
}

/**
 * Indexa las versiones que faltan para que el turno busque en Postgres. Sin
 * esto, un solo texto sin índice (el relleno no corrió o indexar falló al
 * extraer) hacía que cada búsqueda cargara el texto de todo el expediente.
 * Indexar lo que falta nunca lee más que esa búsqueda en memoria, y queda
 * hecho para los turnos siguientes. Null si algo falla o un texto cambió
 * mientras tanto: el turno busca en memoria.
 */
async function completar(buscables: readonly VersionBuscable[], indexadas: readonly VersionIndexada[], porIndexar: readonly VersionBuscable[]) {
  const inicio = Date.now();
  const caracteres = porIndexar.reduce((total, v) => total + v.caracteres, 0);
  try {
    const nuevas = new Map<string, VersionIndexada>();
    for (const v of porIndexar) {
      if (!v.huella || (await indexarVersion(v.versionId)) === null) throw new Error(`el texto de la versión ${v.versionId} cambió o no tiene huella`);
      nuevas.set(v.versionId, { versionId: v.versionId, documento: v.documento, titulo: v.titulo, huella: v.huella });
    }
    console.warn(`expediente: indexadas en el turno ${porIndexar.length} versiones (${caracteres} caracteres) en ${Date.now() - inicio} ms`);
    const previas = new Map(indexadas.map((v) => [v.versionId, v]));
    return buscables.map((v) => previas.get(v.versionId) ?? nuevas.get(v.versionId)!);
  } catch (err) {
    console.warn(`expediente: no se pudo completar el índice (${porIndexar.length} versiones sin indexar), la búsqueda va en memoria:`, err);
    return null;
  }
}

/**
 * Lee un documento del expediente por su nombre, en tramos, con el texto que
 * se extrajo al subirlo (o lo extrae ahora si falta). Así Hugo no carga todo el
 * expediente en cada turno: lee lo que la pregunta necesita.
 */
export function herramientaLeerDocumento(
  documentos: readonly DocumentoConMetadatos[],
  registrar?: (lectura: LecturaExpediente) => void,
) {
  return tool({
    description:
      "Lee un documento del expediente del proyecto por su nombre exacto (del inventario o de buscarEnExpediente), en tramos de unos 30.000 caracteres. " +
      "Para ir a una sección, pasa `desdeTexto` (un título o una frase), o el `desde` de un resultado de buscarEnExpediente. Si la respuesta trae `siguiente`, falta texto: sigue leyendo antes de afirmar que algo no está. " +
      "Cita el documento por su nombre y la página (las marcas de página vienen en el texto).",
    inputSchema: z.object({
      documento: z.string().describe("Nombre del documento tal como sale en el inventario o en buscarEnExpediente."),
      desde: z.number().int().min(0).optional().describe("Carácter desde el que sigue (el `siguiente` de la lectura anterior)."),
      desdeTexto: z.string().optional().describe("Título o frase donde empezar a leer."),
    }),
    execute: async ({ documento, desde, desdeTexto }) => {
      const encontrado = documentoPorNombre(documentos, documento);
      if ("candidatos" in encontrado) {
        return encontrado.candidatos.length
          ? { error: "Ese nombre coincide con varios documentos. Elige uno y pásalo completo.", candidatos: encontrado.candidatos }
          : { error: "Ese documento no está en el expediente. Usa un nombre del inventario o búscalo con buscarEnExpediente." };
      }
      const { doc } = encontrado;
      const leida = await leerDocumento(doc, { desde, desdeTexto });
      if (!leida) return { documento: doc.nombre, error: "El documento no tiene texto legible (puede ser una imagen escaneada sin OCR)." };
      const lectura = { documento: doc.nombre, ...leida, ...(doc.deHugo && { aviso: AVISO_DE_HUGO }) };
      registrar?.(lectura);
      return lectura;
    },
  });
}

/**
 * Lee un tramo de un documento. Con texto vigente guardado, lee de Postgres
 * solo el tramo, salvo con `desdeTexto`, que necesita el texto entero para
 * encontrar la frase. Si no hay texto vigente, lo extrae ahora y lo guarda.
 * Null si el documento no tiene texto legible.
 */
async function leerDocumento(doc: DocumentoConMetadatos, { desde, desdeTexto }: { desde?: number; desdeTexto?: string }): Promise<Lectura | null> {
  if (doc.texto && doc.texto.version === VERSION_EXTRACCION) {
    if (!doc.texto.caracteres) return null;
    if (desdeTexto && desde === undefined) {
      const [guardado] = await textosDeVersiones([doc.versionId]);
      if (guardado) return leerTramo(guardado.texto, { desdeTexto });
    } else {
      const parte = await tramoDeTexto(doc.versionId, desde ?? 0, CARACTERES_POR_LECTURA + 1);
      if (parte) return lecturaDeParte(parte);
    }
  }
  const [entrada] = await entradasExpediente([{ ...doc, texto: null }], descargarDocumento);
  const texto = entrada?.extraido.texto;
  return texto ? leerTramo(texto, { desde, desdeTexto }) : null;
}
