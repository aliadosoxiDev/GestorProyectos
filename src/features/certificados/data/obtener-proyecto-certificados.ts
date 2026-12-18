import "server-only";
import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { documentos, proyectos } from "@/db/schema";

/**
 * La modalidad del proyecto, que decide qué certificados se piden, y cuántos
 * documentos tiene su expediente. Undefined si el proyecto no existe.
 */
export async function obtenerProyectoCertificados(proyectoId: string) {
  const [[fila], [docs]] = await Promise.all([
    db.select({ modalidad: proyectos.modalidad }).from(proyectos).where(eq(proyectos.id, proyectoId)),
    db.select({ total: count() }).from(documentos).where(and(eq(documentos.proyectoId, proyectoId), isNull(documentos.eliminadoEn))),
  ]);
  return fila ? { modalidad: fila.modalidad, documentos: docs?.total ?? 0 } : undefined;
}
