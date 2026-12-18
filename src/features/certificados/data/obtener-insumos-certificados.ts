import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { expedienteConMetadatos } from "@/db/expediente";
import { certificados, ideaciones, planesCertificados, presupuestos, proyectos } from "@/db/schema";

/**
 * Lo que Hugo usa para el paquete: el proyecto, el expediente con los
 * metadatos de su texto, la última idea aprobada y el presupuesto si existen,
 * el plan con el anexo y las indicaciones del equipo, y los documentos que se
 * piden (`ids`). Null si el proyecto no existe.
 */
export async function obtenerInsumosCertificados({ proyectoId, ids = [] }: { proyectoId: string; ids?: readonly string[] }) {
  const [proyecto, documentos, idea, presupuesto, plan, pedidos] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    expedienteConMetadatos(proyectoId),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { perfil: true },
    }),
    db.query.presupuestos.findFirst({ where: eq(presupuestos.proyectoId, proyectoId) }),
    db.query.planesCertificados.findFirst({
      where: eq(planesCertificados.proyectoId, proyectoId),
      columns: { anexo: true, resumen: true, indicaciones: true },
    }),
    ids.length
      ? db
          .select({ id: certificados.id, tipo: certificados.tipo, ambito: certificados.ambito, motivo: certificados.motivo, indicaciones: certificados.indicaciones })
          .from(certificados)
          .where(and(eq(certificados.proyectoId, proyectoId), inArray(certificados.id, [...ids])))
      : Promise.resolve([]),
  ]);
  if (!proyecto) return null;
  return { proyecto, documentos, idea: idea?.perfil ?? null, presupuesto: presupuesto ?? null, plan: plan ?? null, pedidos };
}

export type InsumosCertificados = NonNullable<Awaited<ReturnType<typeof obtenerInsumosCertificados>>>;
