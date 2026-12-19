import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

/** El documento técnico del proyecto que espera revisión, si hay uno. */
export async function obtenerFormulacionEnRevision(proyectoId: string) {
  return db.query.formulaciones.findFirst({
    where: and(eq(formulaciones.proyectoId, proyectoId), eq(formulaciones.estado, "esperando_revision")),
    orderBy: [desc(formulaciones.createdAt)],
    columns: { id: true, documento: true, validacion: true, edicionesDocumento: true },
  });
}
