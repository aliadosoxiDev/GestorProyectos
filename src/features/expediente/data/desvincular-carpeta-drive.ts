import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { archivosDrive, carpetasDrive, documentos } from "@/db/schema";
import { eliminarDocumento } from "./eliminar-documento";

/**
 * Desvincula la carpeta de Drive del proyecto. Con `conservar`, los documentos
 * que trajo siguen en el expediente como subidos a mano. Si no, se quitan del
 * expediente como cualquier documento: los que leyó una evaluación se
 * conservan ocultos. Devuelve las rutas de los archivos que quien llame debe
 * quitar de Storage, o null si el proyecto no tenía carpeta.
 */
export async function desvincularCarpetaDrive(proyectoId: string, { conservar }: { conservar: boolean }) {
  const deDrive = await db
    .select({ id: documentos.id })
    .from(documentos)
    .where(and(eq(documentos.proyectoId, proyectoId), eq(documentos.origen, "drive"), isNull(documentos.eliminadoEn)));

  const archivos: string[] = [];
  if (conservar) {
    if (deDrive.length > 0) {
      await db.update(documentos).set({ origen: "manual" }).where(inArray(documentos.id, deDrive.map((d) => d.id)));
    }
  } else {
    // Uno por uno, con la misma regla que al quitar un documento a mano.
    for (const { id } of deDrive) {
      const quitado = await eliminarDocumento(proyectoId, id);
      if (quitado) archivos.push(...quitado.archivos);
    }
  }

  const borrada = await db.transaction(async (tx) => {
    await tx.delete(archivosDrive).where(eq(archivosDrive.proyectoId, proyectoId));
    return tx.delete(carpetasDrive).where(eq(carpetasDrive.proyectoId, proyectoId)).returning({ id: carpetasDrive.id });
  });
  return borrada.length > 0 ? archivos : null;
}
