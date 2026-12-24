import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { archivosDrive, documentos } from "@/db/schema";
import { eliminarDocumento } from "./eliminar-documento";

/**
 * Lo que el equipo decide sobre un documento cuyo archivo ya no está en la
 * carpeta de Drive. Conservarlo lo deja en el expediente como subido a mano.
 * Quitarlo sigue la regla de cualquier documento, y la sincronización no lo
 * vuelve a traer. Devuelve las rutas que quien llame debe quitar de Storage,
 * o null si el documento no estaba marcado como eliminado en Drive.
 */
export async function decidirEliminadoEnOrigen(proyectoId: string, documentoId: string, { conservar }: { conservar: boolean }) {
  const [marcado] = await db
    .select({ id: archivosDrive.id })
    .from(archivosDrive)
    .where(
      and(eq(archivosDrive.proyectoId, proyectoId), eq(archivosDrive.documentoId, documentoId), eq(archivosDrive.estado, "eliminado_en_origen")),
    );
  if (!marcado) return null;

  if (conservar) {
    await db.transaction(async (tx) => {
      await tx.update(documentos).set({ origen: "manual" }).where(eq(documentos.id, documentoId));
      await tx.delete(archivosDrive).where(eq(archivosDrive.id, marcado.id));
    });
    return [];
  }
  const quitado = await eliminarDocumento(proyectoId, documentoId);
  return quitado?.archivos ?? [];
}
