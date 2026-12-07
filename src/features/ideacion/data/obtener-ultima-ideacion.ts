import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";

/** La ideación más reciente del proyecto, o undefined si nunca se ideó. */
export async function obtenerUltimaIdeacion(proyectoId: string) {
  return db.query.ideaciones.findFirst({
    where: eq(ideaciones.proyectoId, proyectoId),
    orderBy: [desc(ideaciones.createdAt)],
  });
}
