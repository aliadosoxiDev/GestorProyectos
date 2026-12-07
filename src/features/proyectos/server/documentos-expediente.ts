import "server-only";
import { documentoDeReferencia } from "@/features/referencia/server/referencia";
import type { DocumentoVisor, ProyectoDetalle } from "../types";

/** Documentos del expediente listos para el visor. Marca los que vienen de la biblioteca de referencia. */
export function documentosExpediente(proyecto: ProyectoDetalle): DocumentoVisor[] {
  return proyecto.documentos.map((documento) => ({
    id: documento.id,
    nombre: documento.nombre,
    mimeType: documento.mimeType,
    tamanoBytes: documento.tamanoBytes,
    esReferencia: Boolean(documentoDeReferencia(documento.texto?.sha256)),
  }));
}
