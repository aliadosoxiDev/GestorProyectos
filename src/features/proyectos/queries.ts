import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, proyectos } from "@/db/schema";
import { requireUser } from "@/lib/auth";

/** Toda lectura valida la sesión primero (Data Access Layer). */

export async function listarProyectos() {
  await requireUser();
  return db.query.proyectos.findMany({
    orderBy: [desc(proyectos.updatedAt)],
    columns: { id: true, nombre: true, entidad: true, municipio: true, estado: true, updatedAt: true },
  });
}

export async function obtenerProyecto(id: string) {
  await requireUser();
  return db.query.proyectos.findFirst({
    where: eq(proyectos.id, id),
    with: {
      documentos: { orderBy: (d, { asc }) => [asc(d.createdAt)] },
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

export type ProyectoDetalle = NonNullable<Awaited<ReturnType<typeof obtenerProyecto>>>;
