import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, proyectos } from "@/db/schema";

/** El nombre del proyecto y su última evaluación con los resultados, para descargar el detalle por requisito. */
export async function obtenerDetalleRequisitos(proyectoId: string) {
  const proyecto = await db.query.proyectos.findFirst({
    where: eq(proyectos.id, proyectoId),
    columns: { nombre: true },
    with: {
      evaluaciones: {
        orderBy: [desc(evaluaciones.createdAt)],
        limit: 1,
        columns: { estado: true, createdAt: true },
        with: { resultados: { with: { requisito: { columns: { orden: true } } } } },
      },
    },
  });
  if (!proyecto) return null;
  return { nombre: proyecto.nombre, evaluacion: proyecto.evaluaciones[0] ?? null };
}
