import "server-only";
import { entradasExpediente, type DocumentoConTexto } from "@/features/proyectos/server/textos-expediente";
import { descargarDocumento } from "@/lib/storage";
import { idearPerfil, type EntradaIdeador } from "./agente-ideador";

/**
 * Prepara los documentos que subió el equipo (texto guardado y, si van como
 * archivo, el binario) y se los pasa al ideador. Los binarios viven solo
 * dentro de esta llamada: no deben salir de un paso de Inngest.
 */
export async function idearConDocumentos({
  documentos,
  ...entrada
}: Omit<EntradaIdeador, "documentos"> & { documentos: DocumentoConTexto[] }) {
  const entradas = await entradasExpediente(documentos, descargarDocumento);
  return idearPerfil({ ...entrada, documentos: entradas });
}
