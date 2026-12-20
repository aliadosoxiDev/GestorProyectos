import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { avancesIdeacion, ideaciones } from "@/db/schema";

/**
 * El avance más reciente con esa clave entre las ideaciones fallidas sin perfil
 * del proyecto. No se limita al intento anterior: si ese falló antes de llegar
 * a un lote, el lote sigue disponible en un intento previo. La clave ya
 * garantiza que el avance sirva.
 */
export async function recuperarAvance(proyectoId: string, clave: string) {
  const [avance] = await db.select({
    posiciones: avancesIdeacion.posiciones,
    investigacion: ideaciones.investigacion,
    traza: ideaciones.traza,
  }).from(avancesIdeacion).innerJoin(ideaciones, eq(ideaciones.id, avancesIdeacion.ideacionId))
    .where(and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "fallida"),
      isNull(ideaciones.perfil), eq(avancesIdeacion.clave, clave)))
    .orderBy(desc(ideaciones.createdAt))
    .limit(1);
  return avance;
}
