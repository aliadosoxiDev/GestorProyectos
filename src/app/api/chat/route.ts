import { after } from "next/server";
import { asegurarConversacion } from "@/features/chat/data/asegurar-conversacion";
import { guardarMensaje } from "@/features/chat/data/guardar-mensaje";
import { listarMensajes } from "@/features/chat/data/listar-mensajes";
import { obtenerCartera } from "@/features/chat/data/obtener-cartera";
import { prepararCartera } from "@/features/chat/server/cartera";
import { leerTurnoChat } from "@/features/chat/server/leer-turno";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { MAX_HISTORIAL, responder } from "@/features/chat/server/responder";
import { requireUser } from "@/lib/auth";
import { flushTelemetria } from "@/lib/telemetria/langfuse";

// Chat de cartera de la página de inicio: sin proyecto, sobre todos. Corre en
// un route handler por la misma razón que el del proyecto. Ver
// docs/decisiones/2026-12-chat-en-route-handler.md.
export const maxDuration = 300;

const error = (status: number, mensaje: string) => new Response(mensaje, { status });

export async function POST(req: Request) {
  const usuario = await requireUser();

  const turno = await leerTurnoChat(req);
  if (!turno.ok) return turno.respuesta;

  // La cartera se lee antes de crear la conversación y guardar la pregunta:
  // si falla, no queda una pregunta sin respuesta en el historial.
  let contexto: ReturnType<typeof prepararCartera>;
  try {
    const [cartera, indice] = await Promise.all([obtenerCartera(), obtenerIndice()]);
    contexto = prepararCartera(cartera, indice);
  } catch (e) {
    console.error("chat-cartera: no se pudo leer la cartera:", e);
    return error(500, "No se pudo leer la cartera de proyectos. Intenta de nuevo.");
  }

  const { conversacionId, pregunta, titulo, modelo, esfuerzo } = turno;
  const propia = await asegurarConversacion({
    id: conversacionId,
    proyectoId: null,
    usuarioId: usuario.id,
    titulo,
  });
  if (!propia) return error(403, "Esta conversación no es tuya.");

  await guardarMensaje(conversacionId, pregunta);
  const mensajes = await listarMensajes(conversacionId, MAX_HISTORIAL);

  const { respuesta, terminado } = await responder({
    contexto,
    ambito: { tipo: "cartera" },
    conversacionId,
    usuarioId: usuario.id,
    mensajes,
    modelo,
    esfuerzo,
  });
  after(async () => {
    await terminado;
    await flushTelemetria();
  });
  return respuesta;
}
