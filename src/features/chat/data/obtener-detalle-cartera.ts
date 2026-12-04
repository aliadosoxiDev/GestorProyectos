import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";
import { ESTADOS_EVALUACION_VIGENTE } from "./obtener-cartera";

/**
 * El detalle de un proyecto para la herramienta `consultarProyecto` del chat
 * de cartera: sus documentos y la misma evaluación que muestra el resumen (la
 * última con dictamen vigente), con los resultados de cada requisito.
 */
export async function obtenerDetalleCartera(id: string) {
  return db.query.proyectos.findFirst({
    where: eq(proyectos.id, id),
    columns: { nombre: true, estado: true },
    with: {
      documentos: { orderBy: (d, { asc }) => [asc(d.createdAt)], columns: { nombre: true, createdAt: true } },
      evaluaciones: {
        where: (e, { inArray }) => inArray(e.estado, [...ESTADOS_EVALUACION_VIGENTE]),
        orderBy: (e, { desc }) => [desc(e.createdAt)],
        limit: 1,
        columns: { estado: true, createdAt: true, resumen: true, riesgos: true, comentarioRevision: true },
        with: {
          resultados: {
            columns: { veredicto: true, justificacion: true, documentosSoporte: true, accionRequerida: true },
            with: { requisito: { columns: { codigo: true, nombre: true, orden: true, obligatorio: true } } },
          },
        },
      },
    },
  });
}
