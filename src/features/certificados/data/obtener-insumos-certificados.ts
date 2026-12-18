import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { expedienteConMetadatos } from "@/db/expediente";
import { certificados, ideaciones, presupuestos, proyectos } from "@/db/schema";

/**
 * Lo que Hugo usa para redactar los certificados: el proyecto, el expediente
 * con los metadatos de su texto, la última idea aprobada y el presupuesto si
 * existen, y las indicaciones con que el equipo lanzó la redacción. Null si el
 * proyecto no existe.
 */
export async function obtenerInsumosCertificados({ proyectoId, tipo }: { proyectoId: string; tipo: string }) {
  const [proyecto, documentos, idea, presupuesto, fila] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    expedienteConMetadatos(proyectoId),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { perfil: true },
    }),
    db.query.presupuestos.findFirst({ where: eq(presupuestos.proyectoId, proyectoId) }),
    db.query.certificados.findFirst({
      where: and(eq(certificados.proyectoId, proyectoId), eq(certificados.tipo, tipo)),
      columns: { indicaciones: true },
    }),
  ]);
  if (!proyecto) return null;
  return { proyecto, documentos, idea: idea?.perfil ?? null, presupuesto: presupuesto ?? null, indicaciones: fila?.indicaciones ?? null };
}

export type InsumosCertificados = NonNullable<Awaited<ReturnType<typeof obtenerInsumosCertificados>>>;
