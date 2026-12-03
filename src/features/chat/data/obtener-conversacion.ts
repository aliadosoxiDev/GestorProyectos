import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversaciones } from "@/db/schema";
import { listarMensajes } from "./listar-mensajes";

/**
 * Una conversación con sus mensajes, solo si es de esta persona y de este
 * proyecto. Null si no existe o es de otro.
 */
export async function obtenerConversacion(id: string, proyectoId: string, usuarioId: string) {
  const conversacion = await db.query.conversaciones.findFirst({
    where: and(
      eq(conversaciones.id, id),
      eq(conversaciones.proyectoId, proyectoId),
      eq(conversaciones.usuarioId, usuarioId),
    ),
    columns: { id: true },
  });
  if (!conversacion) return null;

  return { id: conversacion.id, mensajes: await listarMensajes(conversacion.id) };
}
