import "server-only";
import type { TextoDocumento } from "@/db/schema";
import { extraerTexto, VERSION_EXTRACCION, type TextoExtraido } from "@/lib/ai/extraer-texto";
import type { DocumentoEntrada } from "@/lib/ai/partes-documento";
import { guardarTextoDocumento } from "../data/guardar-texto-documento";

type DocumentoParaExtraer = { id: string; nombre: string; mimeType: string };

/** Un documento del expediente con el texto que tenga guardado (o null). */
export type DocumentoConTexto = DocumentoParaExtraer & {
  storagePath: string;
  tamanoBytes: number;
  texto: Pick<TextoDocumento, "version" | "estado" | "paginas" | "texto"> | null;
};

const guardar = (documentoId: string, extraido: TextoExtraido) =>
  guardarTextoDocumento({ documentoId, version: VERSION_EXTRACCION, ...extraido });

/** Extrae el texto de un documento ya descargado y lo guarda para las próximas llamadas. */
export async function extraerYGuardar(doc: DocumentoParaExtraer, contenido: Uint8Array): Promise<TextoExtraido> {
  const extraido = await extraerTexto({ ...doc, contenido });
  await guardar(doc.id, extraido);
  return extraido;
}

/**
 * Prepara los documentos para `partesDeExpediente`. Usa el texto guardado si
 * es de la versión actual del extractor. Si falta (documento anterior a la
 * extracción al subir, o la función de Inngest aún no termina) o es viejo, lo
 * extrae ahora y lo guarda. Si guardarlo falla, la llamada sigue con lo
 * extraído.
 */
export async function entradasExpediente(
  documentos: DocumentoConTexto[],
  descargar: (storagePath: string) => Promise<Uint8Array>,
): Promise<DocumentoEntrada[]> {
  return Promise.all(
    documentos.map(async (doc): Promise<DocumentoEntrada> => {
      const base = { nombre: doc.nombre, mimeType: doc.mimeType, tamanoBytes: doc.tamanoBytes };
      if (doc.texto && doc.texto.version === VERSION_EXTRACCION) {
        const { estado, paginas, texto } = doc.texto;
        return { ...base, extraido: { estado, paginas, texto }, descargar: () => descargar(doc.storagePath) };
      }
      const contenido = await descargar(doc.storagePath);
      const extraido = await extraerTexto({ ...doc, contenido });
      await guardar(doc.id, extraido).catch((err: unknown) =>
        console.error(`textos-expediente: no se pudo guardar el texto de ${doc.nombre}:`, err),
      );
      return { ...base, extraido, descargar: async () => contenido };
    }),
  );
}
