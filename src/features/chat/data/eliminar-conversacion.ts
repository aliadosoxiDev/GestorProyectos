import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversaciones } from "@/db/schema";

/** Borra una conversación de la persona con sus mensajes. False si no existe o es de otro. */
export async function eliminarConversacion(id: string, usuarioId: string): Promise<boolean> {
  const filas = await db
    .delete(conversaciones)
    .where(and(eq(conversaciones.id, id), eq(conversaciones.usuarioId, usuarioId)))
    .returning({ id: conversaciones.id });
  return filas.length > 0;
}
