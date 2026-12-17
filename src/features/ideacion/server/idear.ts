import "server-only";
import type { DocumentoExpedienteConMetadatos } from "@/db/expediente";
import { idearPerfil, type EntradaIdeador } from "./agente-ideador";
import { aplicarLectura, prepararEntradas, type LecturaIdea } from "./lotes";

/** Reconstruye las mismas selecciones para cada ronda, sin guardar los archivos en Inngest. */
export async function idearConDocumentos({
  documentos, lectura, ...entrada
}: Omit<EntradaIdeador, "documentos"> & { documentos: DocumentoExpedienteConMetadatos[]; lectura?: LecturaIdea }) {
  const { entradas, versiones, copias } = await prepararEntradas(documentos);
  const seleccion = lectura ? aplicarLectura(entradas, versiones, lectura) : entradas;
  const parciales = seleccion.map((d, i) => d !== entradas[i] ||
    /\[(?:Resumen del CSV:|Documento recortado:|Hoja recortada:|Se omitieron .* filas del catálogo)/.test(d.extraido.texto ?? ""));
  return idearPerfil({ ...entrada, documentos: seleccion, parciales, copias });
}
