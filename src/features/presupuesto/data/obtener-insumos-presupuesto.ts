import "server-only";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { documentos, ideaciones, presupuestos, proyectos } from "@/db/schema";

/**
 * Lo que necesita el agente presupuestador: el proyecto, el expediente (sin
 * el contenido, que está en Storage), la última idea aprobada, de donde salen
 * los componentes y el costo estimado, y el presupuesto y el cronograma que ya hubiera.
 * Devuelve null si el proyecto no existe.
 */
export async function obtenerInsumosPresupuesto(proyectoId: string) {
  const [proyecto, docs, idea, actual] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    db.query.documentos.findMany({
      where: eq(documentos.proyectoId, proyectoId),
      orderBy: [asc(documentos.createdAt), asc(documentos.id)],
      with: { texto: { columns: { version: true, estado: true, paginas: true, texto: true, sha256: true } } },
    }),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { perfil: true },
    }),
    db.query.presupuestos.findFirst({ where: eq(presupuestos.proyectoId, proyectoId), columns: { presupuesto: true, cronograma: true } }),
  ]);
  if (!proyecto) return null;
  return {
    proyecto,
    documentos: docs,
    idea: idea?.perfil ?? null,
    anterior: actual?.presupuesto ?? null,
    cronogramaAnterior: actual?.cronograma ?? null,
  };
}

export type InsumosPresupuesto = NonNullable<Awaited<ReturnType<typeof obtenerInsumosPresupuesto>>>;
