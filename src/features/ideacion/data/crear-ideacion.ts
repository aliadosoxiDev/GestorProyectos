import "server-only";
import { db } from "@/db";
import { ideaciones, type OrigenIdeacion, type RespuestaIdea } from "@/db/schema";

/** `respuestas` son las decisiones que hereda de la idea en que se basa. */
export async function crearIdeacion(valores: {
  proyectoId: string;
  iniciadaPor: string;
  indicaciones: string | null;
  basadaEn: string | null;
  respuestas: RespuestaIdea[];
  /** Por defecto, un pedido del equipo. */
  origen?: OrigenIdeacion;
  /** El hilo donde se lanzó: ahí se ve la corrida. Sin hilo, se ve en el principal. */
  hiloId?: string | null;
}) {
  const [ideacion] = await db.insert(ideaciones).values(valores).returning({ id: ideaciones.id });
  return ideacion;
}
