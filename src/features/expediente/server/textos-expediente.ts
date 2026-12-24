import "server-only";
import type { DocumentoExpedienteConMetadatos, DocumentoExpedienteConTexto } from "@/db/expediente";
import { nombreReferencia } from "@/features/referencia/server/referencia";
import { referenciasPorHuella } from "@/features/referencia/server/indice";
import { extraerTexto, huellaArchivo, VERSION_EXTRACCION, type TextoExtraido } from "@/lib/documentos/extraer-texto";
import type { DocumentoEntrada } from "@/lib/ai/partes-documento";
import { guardarTextoDocumento } from "@/features/expediente/data/guardar-texto-documento";
import { textosDeVersiones } from "@/features/expediente/data/textos-de-versiones";
import { indexarTexto } from "@/features/expediente/server/indexar-texto";

/** La versión de un documento cuyo texto se extrae: el texto se guarda por versión. */
type DocumentoParaExtraer = { versionId: string; nombre: string; mimeType: string };

/** Un documento del expediente, con el archivo de su versión actual y el texto que tenga guardado (o null). */
export type DocumentoConTexto = DocumentoExpedienteConTexto;

/**
 * Guarda el texto y lo indexa para la búsqueda en Postgres. Devuelve si quedó
 * indexado. Si indexar falla, el texto queda guardado sin fragmentos: lo
 * retoman el paso `indexar` de `extraer-texto`, la primera búsqueda del turno
 * (`completarIndice`) o el relleno (`pnpm expediente:indexar`).
 */
async function guardar(versionId: string, extraido: TextoExtraido, sha256: string) {
  const vigente = await guardarTextoDocumento({
    versionId, version: VERSION_EXTRACCION, ...extraido, sha256, conservarVigente: true,
  }) ?? extraido;
  if (!vigente.texto) return { ...vigente, indexado: false };
  const indexado = await indexarTexto(versionId, vigente.texto).then(
    (guardados) => guardados !== null,
    (err: unknown) => {
      console.error(`textos-expediente: no se pudo indexar el texto de la versión ${versionId}:`, err);
      return false;
    },
  );
  return { ...vigente, indexado };
}

/** El nombre del documento de la biblioteca que es este archivo recién leído (su versión no traía huella), o null. */
async function referenciaDe(sha256: string): Promise<string | null> {
  const doc = (await referenciasPorHuella()).get(sha256);
  return doc ? nombreReferencia(doc) : null;
}

/**
 * Extracciones en línea a la vez. Leer un PDF de cientos de páginas ocupa
 * memoria, y un expediente anterior a la extracción al subir puede traer
 * muchos documentos sin texto. Igual que la función de Inngest.
 */
export const MAX_EXTRACCIONES_SIMULTANEAS = 3;

/** Turnos para extraer: deja pasar `limite` a la vez y encola el resto. */
function semaforo(limite: number) {
  let activos = 0;
  const cola: Array<() => void> = [];
  return async <T>(tarea: () => Promise<T>): Promise<T> => {
    if (activos >= limite) await new Promise<void>((resolve) => cola.push(resolve));
    else activos++;
    try {
      return await tarea();
    } finally {
      // El turno pasa directo al siguiente de la cola, sin liberar el cupo.
      const siguiente = cola.shift();
      if (siguiente) siguiente();
      else activos--;
    }
  };
}

/**
 * Extrae el texto de un documento ya descargado y lo guarda para las próximas
 * llamadas. `indexado` dice si quedó en el índice de Postgres.
 */
export async function extraerYGuardar(doc: DocumentoParaExtraer, contenido: Uint8Array): Promise<TextoExtraido & { indexado: boolean }> {
  const extraido = await extraerTexto({ ...doc, contenido });
  return guardar(doc.versionId, extraido, huellaArchivo(contenido));
}

/**
 * Prepara los documentos para `partesDeExpediente`. Usa el texto guardado si
 * es de la versión actual del extractor. Si falta (documento anterior a la
 * extracción al subir, o la función de Inngest aún no termina) o es viejo, lo
 * extrae ahora y lo guarda. Si guardarlo falla, la llamada sigue con lo
 * extraído. Extrae `MAX_EXTRACCIONES_SIMULTANEAS` a la vez. Marca los
 * documentos que son archivos de la biblioteca de referencia (por su huella).
 */
type EntradaConHuella = DocumentoEntrada & { sha256: string | null };

export async function entradasExpediente(
  documentos: DocumentoConTexto[],
  descargar: (storagePath: string) => Promise<Uint8Array>,
  exigirGuardado = false,
): Promise<EntradaConHuella[]> {
  const turno = semaforo(MAX_EXTRACCIONES_SIMULTANEAS);
  return Promise.all(
    documentos.map(async (doc): Promise<EntradaConHuella> => {
      const base = { nombre: doc.nombre, mimeType: doc.mimeType, tamanoBytes: doc.tamanoBytes };
      if (doc.texto && doc.texto.version === VERSION_EXTRACCION) {
        const { estado, paginas, texto } = doc.texto;
        return {
          ...base,
          sha256: doc.sha256,
          categoria: doc.texto.ficha?.categoria,
          extraido: { estado, paginas, texto },
          descargar: () => descargar(doc.storagePath),
          referencia: doc.referencia,
        };
      }
      return turno(async () => {
        const contenido = await descargar(doc.storagePath);
        const extraido = await extraerTexto({ ...doc, contenido });
        const sha256 = huellaArchivo(contenido);
        const vigente = await guardar(doc.versionId, extraido, sha256).catch((err: unknown) => {
          if (exigirGuardado) throw err;
          console.error(`textos-expediente: no se pudo guardar el texto de ${doc.nombre}:`, err);
        });
        return { ...base, sha256, extraido: vigente ?? extraido, descargar: async () => contenido, referencia: doc.referencia ?? (await referenciaDe(sha256)) };
      });
    }),
  );
}

/**
 * Los documentos con el texto guardado de su versión actual, a partir de los
 * metadatos. Para el chat con un expediente chico, que manda todo el texto:
 * con uno grande el turno solo lee lo que piden las herramientas.
 */
export async function conTextoGuardado(documentos: readonly DocumentoExpedienteConMetadatos[]): Promise<DocumentoConTexto[]> {
  const textos = new Map((await textosDeVersiones(documentos.flatMap((d) => (d.texto ? [d.versionId] : [])))).map((t) => [t.versionId, t.texto]));
  return documentos.map((d) => ({ ...d, texto: d.texto && { ...d.texto, texto: textos.get(d.versionId) ?? null } }));
}
