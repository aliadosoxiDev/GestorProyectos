import "server-only";
import { db } from "@/db";
import { ideaciones, type RespuestaIdea } from "@/db/schema";

/** `respuestas` son las decisiones que hereda de la idea en que se basa. */
export async function crearIdeacion(valores: {
  proyectoId: string;
  iniciadaPor: string;
  indicaciones: string | null;
  basadaEn: string | null;
  respuestas: RespuestaIdea[];
}) {
  const [ideacion] = await db.insert(ideaciones).values(valores).returning({ id: ideaciones.id });
  return ideacion;
}
