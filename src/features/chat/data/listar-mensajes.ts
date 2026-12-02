import "server-only";
import { desc, eq } from "drizzle-orm";
import type { UIMessage } from "ai";
import { db } from "@/db";
import { mensajesChat } from "@/db/schema";

/**
 * Los últimos `limite` mensajes de la conversación, del más viejo al más
 * nuevo, en el formato que usan useChat y `convertToModelMessages`.
 */
export async function listarMensajes(conversacionId: string, limite = 200): Promise<UIMessage[]> {
  const filas = await db
    .select({ id: mensajesChat.id, rol: mensajesChat.rol, partes: mensajesChat.partes })
    .from(mensajesChat)
    .where(eq(mensajesChat.conversacionId, conversacionId))
    .orderBy(desc(mensajesChat.createdAt))
    .limit(limite);

  return filas.reverse().map((f) => ({ id: f.id, role: f.rol, parts: f.partes }));
}
