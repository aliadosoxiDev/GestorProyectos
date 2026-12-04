import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversaciones } from "@/db/schema";
import { delAmbito } from "./ambito";

/**
 * Crea la conversación si no existe y confirma que sea de esta persona y de
 * este proyecto (o de cartera, con `proyectoId` null). El id lo genera el navegador al abrir una conversación nueva,
 * así que nunca se confía en él sin esta verificación.
 */
export async function asegurarConversacion(datos: {
  id: string;
  proyectoId: string | null;
  usuarioId: string;
  titulo: string;
}): Promise<boolean> {
  await db.insert(conversaciones).values(datos).onConflictDoNothing({ target: conversaciones.id });

  const propia = await db.query.conversaciones.findFirst({
    where: and(
      eq(conversaciones.id, datos.id),
      delAmbito(datos.proyectoId),
      eq(conversaciones.usuarioId, datos.usuarioId),
    ),
    columns: { id: true },
  });
  return Boolean(propia);
}
