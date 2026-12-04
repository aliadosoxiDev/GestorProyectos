import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversaciones } from "@/db/schema";
import { delAmbito } from "./ambito";
import { listarMensajes } from "./listar-mensajes";

/**
 * Una conversación con sus mensajes, solo si es de esta persona y de este
 * proyecto (o de cartera, con `proyectoId` null). Null si no existe o es de otro.
 */
export async function obtenerConversacion(id: string, proyectoId: string | null, usuarioId: string) {
  const conversacion = await db.query.conversaciones.findFirst({
    where: and(
      eq(conversaciones.id, id),
      delAmbito(proyectoId),
      eq(conversaciones.usuarioId, usuarioId),
    ),
    columns: { id: true },
  });
  if (!conversacion) return null;

  return { id: conversacion.id, mensajes: await listarMensajes(conversacion.id) };
}
