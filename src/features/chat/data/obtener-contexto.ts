import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

/**
 * Lo que el asistente necesita del proyecto: sus datos básicos y la lista de
 * documentos (sin contenido, que está en Storage). Null si no existe.
 */
export async function obtenerContexto(proyectoId: string) {
  const proyecto = await db.query.proyectos.findFirst({
    where: eq(proyectos.id, proyectoId),
    columns: { id: true, nombre: true, entidad: true, municipio: true, departamento: true, estado: true },
    with: {
      documentos: {
        orderBy: (d, { asc }) => [asc(d.createdAt)],
        columns: { nombre: true, mimeType: true, storagePath: true },
      },
    },
  });
  return proyecto ?? null;
}

export type ContextoProyecto = NonNullable<Awaited<ReturnType<typeof obtenerContexto>>>;
