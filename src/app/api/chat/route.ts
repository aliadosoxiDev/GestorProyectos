import type { UIMessage } from "ai";
import { after } from "next/server";
import { asegurarConversacion } from "@/features/chat/data/asegurar-conversacion";
import { guardarMensaje } from "@/features/chat/data/guardar-mensaje";
import { listarMensajes } from "@/features/chat/data/listar-mensajes";
import { obtenerCartera } from "@/features/chat/data/obtener-cartera";
import { MAX_CARACTERES_PREGUNTA, textoDePregunta, turnoSchema } from "@/features/chat/schemas";
import { prepararCartera } from "@/features/chat/server/cartera";
import { MAX_HISTORIAL, responder } from "@/features/chat/server/responder";
import { requireUser } from "@/lib/auth";
import { flushTelemetria } from "@/lib/telemetry";

// Chat de cartera de la página de inicio: sin proyecto, sobre todos. Corre en
// un route handler por la misma razón que el del proyecto. Ver
// docs/decisiones/2026-12-chat-en-route-handler.md.
export const maxDuration = 300;

const error = (status: number, mensaje: string) => new Response(mensaje, { status });

export async function POST(req: Request) {
  const usuario = await requireUser();

  const turno = turnoSchema.safeParse(await req.json().catch(() => null));
  if (!turno.success) return error(400, "La pregunta no es válida.");
  const texto = textoDePregunta(turno.data.mensaje.parts);
  if (!texto) return error(400, "Escribe una pregunta.");
  if (texto.length > MAX_CARACTERES_PREGUNTA) {
    return error(400, `La pregunta supera los ${MAX_CARACTERES_PREGUNTA} caracteres.`);
  }

  // La cartera se lee antes de crear la conversación y guardar la pregunta:
  // si falla, no queda una pregunta sin respuesta en el historial.
  let contexto: ReturnType<typeof prepararCartera>;
  try {
    contexto = prepararCartera(await obtenerCartera());
  } catch (e) {
    console.error("chat-cartera: no se pudo leer la cartera:", e);
    return error(500, "No se pudo leer la cartera de proyectos. Intenta de nuevo.");
  }

  const { conversacionId } = turno.data;
  const propia = await asegurarConversacion({
    id: conversacionId,
    proyectoId: null,
    usuarioId: usuario.id,
    titulo: texto.slice(0, 120),
  });
  if (!propia) return error(403, "Esta conversación no es tuya.");

  const pregunta: UIMessage = { id: turno.data.mensaje.id, role: "user", parts: [{ type: "text", text: texto }] };
  await guardarMensaje(conversacionId, pregunta);
  const mensajes = await listarMensajes(conversacionId, MAX_HISTORIAL);

  const { respuesta, terminado } = await responder({
    contexto,
    ambito: { tipo: "cartera" },
    conversacionId,
    usuarioId: usuario.id,
    mensajes,
    modelo: turno.data.modelo,
    esfuerzo: turno.data.esfuerzo,
  });
  after(async () => {
    await terminado;
    await flushTelemetria();
  });
  return respuesta;
}
