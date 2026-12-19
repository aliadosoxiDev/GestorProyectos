import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { observacionesRadicacion } from "@/db/schema";

/** Las observaciones de la radicación del proyecto, de la más antigua a la más reciente. */
export function listarObservaciones(proyectoId: string) {
  return db.query.observacionesRadicacion.findMany({
    where: eq(observacionesRadicacion.proyectoId, proyectoId),
    columns: {
      id: true,
      emisor: true,
      entidad: true,
      texto: true,
      recibidaEl: true,
      plazo: true,
      respuesta: true,
      respondidaEn: true,
      versionModeloId: true,
    },
    orderBy: [asc(observacionesRadicacion.recibidaEl), asc(observacionesRadicacion.createdAt)],
  });
}
