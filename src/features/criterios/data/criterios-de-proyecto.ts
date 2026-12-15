import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { criteriosLinea, proyectos } from "@/db/schema";

/** La línea del proyecto y sus criterios aprobados. Sin línea o sin criterios, `contenido` es null. */
export async function criteriosDeProyecto(proyectoId: string) {
  const [fila] = await db
    .select({ linea: proyectos.lineaInversion, contenido: criteriosLinea.contenido })
    .from(proyectos)
    .leftJoin(criteriosLinea, eq(criteriosLinea.linea, proyectos.lineaInversion))
    .where(eq(proyectos.id, proyectoId));
  return fila ?? null;
}
