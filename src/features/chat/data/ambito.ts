import "server-only";
import { eq, isNull } from "drizzle-orm";
import { conversaciones } from "@/db/schema";

/**
 * Condición de ámbito de una conversación: las de un proyecto, o las de
 * cartera (sin proyecto) cuando `proyectoId` es null.
 */
export const delAmbito = (proyectoId: string | null) =>
  proyectoId ? eq(conversaciones.proyectoId, proyectoId) : isNull(conversaciones.proyectoId);
