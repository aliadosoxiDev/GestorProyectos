import "server-only";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { documentos, evaluaciones, formulaciones, ideaciones, presupuestos, proyectos } from "@/db/schema";

/**
 * Lo que Hugo necesita para contestar en un hilo de Estructuración o
 * Formulación: el proyecto, el expediente con el texto que tenga guardado, la
 * idea aprobada, la última evaluación con sus resultados, el presupuesto y el
 * cronograma, y la última formulación. Null si el proyecto no existe.
 */
export async function obtenerContextoFase(proyectoId: string) {
  const [proyecto, docs, idea, evaluacion, presupuesto, formulacion] = await Promise.all([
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
    db.query.evaluaciones.findFirst({
      where: eq(evaluaciones.proyectoId, proyectoId),
      orderBy: [desc(evaluaciones.createdAt)],
      with: { resultados: true },
    }),
    db.query.presupuestos.findFirst({ where: eq(presupuestos.proyectoId, proyectoId) }),
    db.query.formulaciones.findFirst({
      where: eq(formulaciones.proyectoId, proyectoId),
      orderBy: [desc(formulaciones.createdAt)],
    }),
  ]);
  if (!proyecto) return null;
  return {
    proyecto,
    documentos: docs,
    idea: idea?.perfil ?? null,
    evaluacion: evaluacion ?? null,
    presupuesto: presupuesto ?? null,
    formulacion: formulacion ?? null,
  };
}

export type ContextoFase = NonNullable<Awaited<ReturnType<typeof obtenerContextoFase>>>;
