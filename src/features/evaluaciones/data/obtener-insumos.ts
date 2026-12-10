import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos, proyectos, requisitos } from "@/db/schema";
import { catalogoDe } from "@/features/catalogos/clasificacion";

/**
 * Lo que necesita el agente evaluador: el proyecto, el catálogo activo de su
 * modalidad, opción de vinculación y fase, y la lista de documentos (sin el contenido, que está en Storage).
 * Devuelve null si el proyecto no existe.
 */
export async function obtenerInsumos(proyectoId: string) {
  const proyecto = await db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) });
  if (!proyecto) return null;
  const clasificacion = catalogoDe(proyecto);
  // `solicitarEvaluacion` ya lo impide: un proyecto en ideación no se evalúa.
  if (!clasificacion || !proyecto.entidad) throw new Error(`El proyecto ${proyectoId} no tiene clasificación normativa ni entidad beneficiaria`);

  const [catalogo, docs] = await Promise.all([
    db.query.requisitos.findMany({
      where: and(
        eq(requisitos.modalidad, clasificacion.modalidad),
        eq(requisitos.opcion, clasificacion.opcion),
        eq(requisitos.fase, clasificacion.fase),
        eq(requisitos.activo, true),
      ),
      orderBy: [asc(requisitos.orden), asc(requisitos.codigo)],
    }),
    db.query.documentos.findMany({
      where: eq(documentos.proyectoId, proyectoId),
      // El id desempata: el orden fija lo que lee el modelo y la huella de la evaluación.
      orderBy: [asc(documentos.createdAt), asc(documentos.id)],
      with: { texto: { columns: { version: true, estado: true, paginas: true, texto: true, sha256: true } } },
    }),
  ]);

  return { proyecto: { ...proyecto, ...clasificacion, entidad: proyecto.entidad }, requisitos: catalogo, documentos: docs };
}
