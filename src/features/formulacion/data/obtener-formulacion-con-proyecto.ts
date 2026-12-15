import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

/** Una formulación con su proyecto, para volver a armar su PDF. */
export async function obtenerFormulacionConProyecto(formulacionId: string) {
  return db.query.formulaciones.findFirst({
    where: eq(formulaciones.id, formulacionId),
    columns: { id: true, estado: true, documento: true, createdAt: true, edicionesDocumento: true, pdfDeEdicion: true, validacion: true, rondas: true },
    with: { proyecto: true },
  });
}
