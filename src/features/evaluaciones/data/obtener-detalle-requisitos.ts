import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { detenidasAlFinal } from "@/db/detenidas";
import { evaluaciones, proyectos } from "@/db/schema";

/** El nombre del proyecto, su etapa y origen, y su última evaluación con los resultados, para descargar el detalle por requisito. */
export async function obtenerDetalleRequisitos(proyectoId: string) {
  const proyecto = await db.query.proyectos.findFirst({
    where: eq(proyectos.id, proyectoId),
    columns: { nombre: true, estado: true, origen: true },
    with: {
      evaluaciones: {
        orderBy: [detenidasAlFinal(evaluaciones), desc(evaluaciones.createdAt)],
        limit: 1,
        columns: { estado: true, createdAt: true },
        with: { resultados: { with: { requisito: { columns: { orden: true, exigibleDesde: true } } } } },
      },
    },
  });
  if (!proyecto) return null;
  return { nombre: proyecto.nombre, contexto: { estado: proyecto.estado, origen: proyecto.origen }, evaluacion: proyecto.evaluaciones[0] ?? null };
}
