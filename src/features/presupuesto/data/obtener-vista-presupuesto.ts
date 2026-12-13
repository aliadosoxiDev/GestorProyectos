import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, presupuestos } from "@/db/schema";

/**
 * Lo que muestra el paso de presupuesto y cronograma: la fila del proyecto
 * (o null si nadie lo ha armado) y el costo estimado de la idea aprobada,
 * para avisar si el total se sale de ese rango.
 */
export async function obtenerVistaPresupuesto(proyectoId: string) {
  const [fila, idea] = await Promise.all([
    db.query.presupuestos.findFirst({ where: eq(presupuestos.proyectoId, proyectoId) }),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { perfil: true },
    }),
  ]);
  return { fila: fila ?? null, costoEstimado: idea?.perfil?.costoEstimado?.rango ?? null };
}

export type VistaPresupuesto = Awaited<ReturnType<typeof obtenerVistaPresupuesto>>;
