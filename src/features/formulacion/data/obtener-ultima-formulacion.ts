import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { detenidasAlFinal } from "@/db/detenidas";
import { formulaciones } from "@/db/schema";

/** La formulación más reciente del proyecto, o undefined si nunca se formuló. */
export async function obtenerUltimaFormulacion(proyectoId: string) {
  return db.query.formulaciones.findFirst({
    where: eq(formulaciones.proyectoId, proyectoId),
    orderBy: [detenidasAlFinal(formulaciones), desc(formulaciones.createdAt)],
  });
}
