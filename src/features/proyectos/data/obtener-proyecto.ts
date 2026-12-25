import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { detenidasAlFinal } from "@/db/detenidas";
import { expedienteVigente } from "@/db/expediente";
import { archivosDrive, evaluaciones, proyectos } from "@/db/schema";
import { obtenerCarpetaDrive } from "@/features/expediente/data/obtener-carpeta-drive";

/**
 * Proyecto con su expediente vigente (cada documento con su versión actual),
 * la última evaluación con sus resultados y las versiones que leyó, y la
 * carpeta de Google Drive vinculada con los documentos cuyo archivo ya no
 * está en ella.
 */
export async function obtenerProyecto(id: string) {
  const [proyecto, documentos, carpetaDrive, eliminadosEnDrive] = await Promise.all([
    db.query.proyectos.findFirst({
      where: eq(proyectos.id, id),
      with: {
        evaluaciones: {
          orderBy: [detenidasAlFinal(evaluaciones), desc(evaluaciones.createdAt)],
          limit: 1,
          with: {
            resultados: {
              with: { requisito: { columns: { orden: true, exigibleDesde: true, verificaCon: true, responsable: true } } },
            },
            versiones: {
              columns: { versionId: true, nombre: true, leida: true, cobertura: true },
              with: { version: { columns: { documentoId: true, numero: true, mimeType: true, tamanoBytes: true } } },
            },
          },
        },
      },
    }),
    expedienteVigente(id),
    obtenerCarpetaDrive(id),
    db
      .select({ documentoId: archivosDrive.documentoId })
      .from(archivosDrive)
      .where(and(eq(archivosDrive.proyectoId, id), eq(archivosDrive.estado, "eliminado_en_origen"), isNotNull(archivosDrive.documentoId))),
  ]);
  return proyecto
    ? { ...proyecto, documentos, carpetaDrive, eliminadosEnDrive: eliminadosEnDrive.flatMap((a) => (a.documentoId ? [a.documentoId] : [])) }
    : undefined;
}
