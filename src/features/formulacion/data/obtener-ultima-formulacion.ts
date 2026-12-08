import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

/** La formulación más reciente del proyecto, o undefined si nunca se formuló. */
export async function obtenerUltimaFormulacion(proyectoId: string) {
  return db.query.formulaciones.findFirst({
    where: eq(formulaciones.proyectoId, proyectoId),
    orderBy: [desc(formulaciones.createdAt)],
  });
}
