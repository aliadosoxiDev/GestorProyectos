import "server-only";
import type { EstadoTexto } from "@/db/schema";
import { avisoVista, vistaArchivoStorage, type ResultadoVista } from "@/features/referencia/server/vista-original";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { crearUrlDeDescarga, descargarDocumento } from "@/lib/storage";
import { extraerYGuardar } from "./textos-expediente";

/** Prepara la vista previa de un documento del expediente dentro del visor modal. */
export async function vistaDocumentoExpediente(doc: {
  storagePath: string;
  nombre: string;
  mimeType: string;
}): Promise<ResultadoVista> {
  try {
    return await vistaArchivoStorage({
      storagePath: doc.storagePath,
      titulo: doc.nombre,
      nombre: doc.nombre,
      mimeType: doc.mimeType,
    });
  } catch (e) {
    console.error("proyectos: no se pudo preparar la vista del documento:", e);
    return { respuesta: avisoVista("No se pudo cargar la vista previa del documento.", 500) };
  }
}

/** URL firmada para descargar el documento original del expediente con su nombre. */
export function urlDescargaDocumento(doc: { storagePath: string; nombre: string }) {
  return crearUrlDeDescarga(doc.storagePath, doc.nombre);
}

/** Devuelve el texto extraído vigente del documento o lo extrae y guarda bajo demanda. */
export async function textoParaVisor(doc: {
  versionId: string;
  nombre: string;
  mimeType: string;
  storagePath: string;
  texto: { version: number; estado: EstadoTexto; paginas: number; texto: string | null } | null;
}) {
  if (doc.texto && doc.texto.version === VERSION_EXTRACCION) {
    return {
      estado: doc.texto.estado,
      paginas: doc.texto.paginas,
      texto: doc.texto.texto,
    };
  }
  const bytes = await descargarDocumento(doc.storagePath);
  return extraerYGuardar(doc, bytes);
}
