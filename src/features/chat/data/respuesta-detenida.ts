import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { conversaciones, mensajesChat } from "@/db/schema";
import { AVISO_DETENIDA, idDetenida } from "../detenida";

/** Si la persona detuvo la respuesta a esta pregunta. */
export async function respuestaDetenida(preguntaId: string) {
  const fila = await db.query.mensajesChat.findFirst({ where: eq(mensajesChat.id, idDetenida(preguntaId)), columns: { id: true } });
  return Boolean(fila);
}

/**
 * Detiene la respuesta a una pregunta de cartera de esta persona: deja en su
 * lugar un mensaje que el turno en curso ve para cortar el modelo, y donde
 * guarda lo que alcanzó a escribir. `sin_pregunta`: la pregunta todavía no se
 * guarda, o no es suya.
 */
export async function detenerRespuesta(datos: {
  conversacionId: string;
  preguntaId: string;
  usuarioId: string;
}): Promise<"detenida" | "ya_respondida" | "sin_pregunta"> {
  const { conversacionId, preguntaId, usuarioId } = datos;
  return db.transaction(async (tx) => {
    // El bloqueo ordena esto con `guardarMensaje`: o se detiene o ya se respondió.
    const [propia] = await tx
      .select({ id: conversaciones.id })
      .from(conversaciones)
      .where(and(eq(conversaciones.id, conversacionId), eq(conversaciones.usuarioId, usuarioId)))
      .for("update");
    if (!propia) return "sin_pregunta";
    const [pregunta] = await tx
      .select({ createdAt: mensajesChat.createdAt })
      .from(mensajesChat)
      .where(and(eq(mensajesChat.id, preguntaId), eq(mensajesChat.conversacionId, conversacionId), eq(mensajesChat.rol, "user")));
    if (!pregunta) return "sin_pregunta";
    const [respuesta] = await tx
      .select({ id: mensajesChat.id })
      .from(mensajesChat)
      .where(and(eq(mensajesChat.conversacionId, conversacionId), eq(mensajesChat.rol, "assistant"), gt(mensajesChat.createdAt, pregunta.createdAt)))
      .limit(1);
    if (respuesta) return "ya_respondida";
    await tx.insert(mensajesChat).values({
      id: idDetenida(preguntaId),
      conversacionId,
      rol: "assistant",
      partes: [{ type: "text", text: AVISO_DETENIDA }],
      // Justo después de su pregunta, aunque la persona ya haya enviado otra.
      createdAt: new Date(pregunta.createdAt.getTime() + 1),
    });
    return "detenida";
  });
}
