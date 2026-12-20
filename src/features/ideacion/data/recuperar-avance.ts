import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { avancesIdeacion, ideaciones } from "@/db/schema";

export async function recuperarAvance(proyectoId: string, intento: string, clave: string) {
  const [avance] = await db.select({
    posiciones: avancesIdeacion.posiciones,
    investigacion: ideaciones.investigacion,
    traza: ideaciones.traza,
  }).from(avancesIdeacion).innerJoin(ideaciones, eq(ideaciones.id, avancesIdeacion.ideacionId))
    .where(and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "fallida"),
      eq(ideaciones.id, intento), eq(avancesIdeacion.clave, clave)));
  return avance;
}
