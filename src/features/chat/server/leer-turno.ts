import "server-only";
import type { UIMessage } from "ai";
import { MAX_CARACTERES_PREGUNTA, textoDePregunta, turnoSchema } from "../schemas";
import type { Esfuerzo } from "@/lib/esfuerzos";

export type TurnoLeido =
  | {
      ok: true;
      conversacionId: string;
      pregunta: UIMessage;
      /** Título para una conversación nueva: el inicio de la pregunta. */
      titulo: string;
      modelo: string | undefined;
      esfuerzo: Esfuerzo | undefined;
    }
  | { ok: false; respuesta: Response };

/**
 * Valida el cuerpo JSON de una petición de chat (`POST /api/chat` y
 * `POST /api/proyectos/[id]/chat`) y construye el mensaje de usuario a guardar.
 */
export async function leerTurnoChat(req: Request): Promise<TurnoLeido> {
  const turno = turnoSchema.safeParse(await req.json().catch(() => null));
  if (!turno.success) return { ok: false, respuesta: new Response("La pregunta no es válida.", { status: 400 }) };

  const texto = textoDePregunta(turno.data.mensaje.parts);
  if (!texto) return { ok: false, respuesta: new Response("Escribe una pregunta.", { status: 400 }) };
  if (texto.length > MAX_CARACTERES_PREGUNTA) {
    return {
      ok: false,
      respuesta: new Response(`La pregunta supera los ${MAX_CARACTERES_PREGUNTA} caracteres.`, { status: 400 }),
    };
  }

  return {
    ok: true,
    conversacionId: turno.data.conversacionId,
    pregunta: { id: turno.data.mensaje.id, role: "user", parts: [{ type: "text", text: texto }] },
    titulo: texto.slice(0, 120),
    modelo: turno.data.modelo,
    esfuerzo: turno.data.esfuerzo,
  };
}
