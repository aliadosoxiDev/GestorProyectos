import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

/** Una formulación por id. Con `proyectoId`, solo si es de ese proyecto. */
export async function obtenerFormulacion(formulacionId: string, proyectoId?: string) {
  return db.query.formulaciones.findFirst({
    where: proyectoId
      ? and(eq(formulaciones.id, formulacionId), eq(formulaciones.proyectoId, proyectoId))
      : eq(formulaciones.id, formulacionId),
    columns: { id: true, proyectoId: true, estado: true, pdfPath: true, documento: true, datos: true, createdAt: true, edicionesDocumento: true, pdfDeEdicion: true, validacion: true },
  });
}
