import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { propuestasCriterios, type LineaInversion } from "@/db/schema";

/** Los cambios a los criterios de una línea que esperan revisión del equipo. */
export async function listarPropuestasCriterios(linea: LineaInversion) {
  return db
    .select({ tituloDocumento: propuestasCriterios.tituloDocumento, contenido: propuestasCriterios.contenido, creada: propuestasCriterios.createdAt })
    .from(propuestasCriterios)
    .where(and(eq(propuestasCriterios.linea, linea), eq(propuestasCriterios.estado, "pendiente")))
    .orderBy(desc(propuestasCriterios.createdAt));
}
