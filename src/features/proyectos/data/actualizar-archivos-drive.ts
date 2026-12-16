import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { archivosDrive, documentos } from "@/db/schema";

/**
 * Aplica lo que no requiere descargar: renombra los documentos que cambiaron
 * de ruta (o solo de versión de Drive, sin cambiar el contenido), marca los
 * que ya no están en la carpeta y reactiva los que volvieron.
 */
export async function actualizarArchivosDrive({
  proyectoId,
  metadatos,
  desaparecidos,
  reaparecidos,
}: {
  proyectoId: string;
  metadatos: { archivoId: string; documentoId: string; ruta: string; nombre: string; versionDrive: string }[];
  desaparecidos: string[];
  reaparecidos: string[];
}) {
  await db.transaction(async (tx) => {
    const delProyecto = (archivoId: string) => and(eq(archivosDrive.proyectoId, proyectoId), eq(archivosDrive.archivoId, archivoId));
    for (const m of metadatos) {
      await tx.update(archivosDrive).set({ ruta: m.ruta, versionDrive: m.versionDrive }).where(delProyecto(m.archivoId));
      await tx
        .update(documentos)
        .set({ nombre: m.nombre })
        .where(and(eq(documentos.id, m.documentoId), eq(documentos.proyectoId, proyectoId)));
    }
    const conEstado = (ids: string[], estado: "activo" | "eliminado_en_origen") =>
      ids.length > 0
        ? tx
            .update(archivosDrive)
            .set({ estado })
            .where(and(eq(archivosDrive.proyectoId, proyectoId), inArray(archivosDrive.archivoId, ids)))
        : undefined;
    await conEstado(desaparecidos, "eliminado_en_origen");
    await conEstado(reaparecidos, "activo");
  });
}
