import "server-only";
import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { documentos, proyectos } from "@/db/schema";
import { modalidadCertificados } from "./modalidad-certificados";

/**
 * La modalidad del proyecto, que decide qué certificados se piden, sus
 * municipios para agregar documentos por municipio, y cuántos documentos
 * tiene su expediente. Undefined si el proyecto no existe.
 */
export async function obtenerProyectoCertificados(proyectoId: string) {
  const [[fila], [docs]] = await Promise.all([
    db.select({ id: proyectos.id, estado: proyectos.estado, modalidad: proyectos.modalidad, municipios: proyectos.municipios, departamento: proyectos.departamento, otrosTerritorios: proyectos.otrosTerritorios }).from(proyectos).where(eq(proyectos.id, proyectoId)),
    db.select({ total: count() }).from(documentos).where(and(eq(documentos.proyectoId, proyectoId), isNull(documentos.eliminadoEn))),
  ]);
  if (!fila) return undefined;
  return {
    enIdeacion: fila.estado === "ideacion",
    registrada: fila.modalidad,
    modalidad: await modalidadCertificados(fila),
    municipios: fila.municipios,
    departamento: fila.departamento,
    otrosTerritorios: fila.otrosTerritorios,
    documentos: docs?.total ?? 0,
  };
}
