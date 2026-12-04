import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, proyectos } from "@/db/schema";

/** Proyecto con sus documentos y la última evaluación con sus resultados. */
export async function obtenerProyecto(id: string) {
  return db.query.proyectos.findFirst({
    where: eq(proyectos.id, id),
    with: {
      documentos: {
        orderBy: (d, { asc }) => [asc(d.createdAt)],
        // La huella reconoce los documentos de la biblioteca subidos al expediente.
        with: { texto: { columns: { sha256: true } } },
      },
      evaluaciones: {
        orderBy: [desc(evaluaciones.createdAt)],
        limit: 1,
        with: {
          resultados: {
            with: { requisito: { columns: { codigo: true, nombre: true, orden: true, obligatorio: true } } },
          },
        },
      },
    },
  });
}
