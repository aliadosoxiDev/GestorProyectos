import "server-only";
import { and, eq } from "drizzle-orm";
import type { UIMessage } from "ai";
import { db } from "@/db";
import { conversaciones, mensajesChat } from "@/db/schema";
import { AVISO_DETENIDA, idDetenida } from "../detenida";

export type ConsumoRespuesta = {
  modelo: string;
  entrada: number;
  salida: number;
  cacheLectura: number;
  cacheEscritura: number;
};

/**
 * Guarda un mensaje y marca la conversación como recién usada. Un id repetido
 * (el navegador reenvía la misma pregunta) no duplica el mensaje. Si la persona
 * detuvo la respuesta a `preguntaId`, lo que Hugo alcanzó a escribir completa
 * el mensaje que quedó en su lugar (ver `detenerRespuesta`).
 */
export async function guardarMensaje(conversacionId: string, mensaje: UIMessage, consumo?: ConsumoRespuesta, preguntaId?: string) {
  const rol = mensaje.role;
  if (rol !== "user" && rol !== "assistant") throw new Error(`Rol de mensaje no soportado: ${rol}`);

  const uso = {
    modelo: consumo?.modelo,
    tokensEntrada: consumo?.entrada,
    tokensSalida: consumo?.salida,
    tokensCacheLectura: consumo?.cacheLectura,
    tokensCacheEscritura: consumo?.cacheEscritura,
  };
  await db.transaction(async (tx) => {
    // Va primero: bloquea la conversación, y así no se cruza con `detenerRespuesta`.
    await tx.update(conversaciones).set({ updatedAt: new Date() }).where(eq(conversaciones.id, conversacionId));
    if (preguntaId) {
      const detenidas = await tx
        .update(mensajesChat)
        .set({ partes: [...mensaje.parts, { type: "text", text: AVISO_DETENIDA }], ...uso })
        .where(and(eq(mensajesChat.id, idDetenida(preguntaId)), eq(mensajesChat.conversacionId, conversacionId)))
        .returning({ id: mensajesChat.id });
      if (detenidas.length > 0) return;
    }
    await tx
      .insert(mensajesChat)
      .values({ id: mensaje.id, conversacionId, rol, partes: mensaje.parts, ...uso })
      .onConflictDoNothing({ target: mensajesChat.id });
  });
}
