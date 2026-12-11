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
}) {
  const [ideacion] = await db.insert(ideaciones).values(valores).returning({ id: ideaciones.id });
  return ideacion;
}
