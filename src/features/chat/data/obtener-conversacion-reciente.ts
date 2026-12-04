import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversaciones } from "@/db/schema";
import { delAmbito } from "./ambito";
import { listarMensajes } from "./listar-mensajes";

/** La última conversación de la persona en el proyecto (o en cartera, con `proyectoId` null), con sus mensajes. Null si no tiene. */
export async function obtenerConversacionReciente(proyectoId: string | null, usuarioId: string) {
  const conversacion = await db.query.conversaciones.findFirst({
    where: and(delAmbito(proyectoId), eq(conversaciones.usuarioId, usuarioId)),
    orderBy: [desc(conversaciones.updatedAt)],
    columns: { id: true },
  });
  if (!conversacion) return null;

  return { id: conversacion.id, mensajes: await listarMensajes(conversacion.id) };
}
