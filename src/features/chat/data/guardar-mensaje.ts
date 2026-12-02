import "server-only";
import { eq } from "drizzle-orm";
import type { UIMessage } from "ai";
import { db } from "@/db";
import { conversaciones, mensajesChat } from "@/db/schema";

export type ConsumoRespuesta = {
  modelo: string;
  entrada: number;
  salida: number;
  cacheLectura: number;
  cacheEscritura: number;
};

/**
 * Guarda un mensaje y marca la conversación como recién usada. Un id repetido
 * (el navegador reenvía la misma pregunta) no duplica el mensaje.
 */
export async function guardarMensaje(conversacionId: string, mensaje: UIMessage, consumo?: ConsumoRespuesta) {
  const rol = mensaje.role;
  if (rol !== "user" && rol !== "assistant") throw new Error(`Rol de mensaje no soportado: ${rol}`);

  await db.transaction(async (tx) => {
    await tx
      .insert(mensajesChat)
      .values({
        id: mensaje.id,
        conversacionId,
        rol,
        partes: mensaje.parts,
        modelo: consumo?.modelo,
        tokensEntrada: consumo?.entrada,
        tokensSalida: consumo?.salida,
        tokensCacheLectura: consumo?.cacheLectura,
        tokensCacheEscritura: consumo?.cacheEscritura,
      })
      .onConflictDoNothing({ target: mensajesChat.id });
    await tx.update(conversaciones).set({ updatedAt: new Date() }).where(eq(conversaciones.id, conversacionId));
  });
}
