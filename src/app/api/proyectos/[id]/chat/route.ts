import type { UIMessage } from "ai";
import { after } from "next/server";
import { z } from "zod";
import { asegurarConversacion } from "@/features/chat/data/asegurar-conversacion";
import { guardarMensaje } from "@/features/chat/data/guardar-mensaje";
import { listarMensajes } from "@/features/chat/data/listar-mensajes";
import { obtenerContexto } from "@/features/chat/data/obtener-contexto";
import { MAX_CARACTERES_PREGUNTA, textoDePregunta, turnoSchema } from "@/features/chat/schemas";
import { MAX_HISTORIAL, prepararExpediente, responder } from "@/features/chat/server/responder";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";
import { requireUser } from "@/lib/auth";
import { flushTelemetria } from "@/lib/telemetry";

// Excepción a "IA en Inngest": un chat necesita respuesta en vivo. Ver
// docs/decisiones/2026-12-chat-en-route-handler.md.
export const maxDuration = 300;

const error = (status: number, mensaje: string) => new Response(mensaje, { status });

export async function POST(req: Request, ctx: RouteContext<"/api/proyectos/[id]/chat">) {
  const usuario = await requireUser();
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return error(404, "Proyecto no encontrado.");

  const turno = turnoSchema.safeParse(await req.json().catch(() => null));
  if (!turno.success) return error(400, "La pregunta no es válida.");
  const texto = textoDePregunta(turno.data.mensaje.parts);
  if (!texto) return error(400, "Escribe una pregunta.");
  if (texto.length > MAX_CARACTERES_PREGUNTA) {
    return error(400, `La pregunta supera los ${MAX_CARACTERES_PREGUNTA} caracteres.`);
  }

  const proyecto = await obtenerContexto(id);
  if (!proyecto) return error(404, "Proyecto no encontrado.");

  // El expediente se prepara antes de crear la conversación y guardar la
  // pregunta: si no se puede leer, no queda una conversación vacía ni una
  // pregunta sin respuesta en el historial.
  let expediente: Awaited<ReturnType<typeof prepararExpediente>>;
  try {
    expediente = await prepararExpediente(proyecto);
  } catch (e) {
    if (e instanceof ExpedienteDemasiadoGrandeError) return error(413, e.message);
    console.error("chat-proyecto: no se pudo preparar el expediente:", e);
    return error(500, "No se pudo leer el expediente. Intenta de nuevo.");
  }

  const { conversacionId } = turno.data;
  const propia = await asegurarConversacion({
    id: conversacionId,
    proyectoId: id,
    usuarioId: usuario.id,
    titulo: texto.slice(0, 120),
  });
  if (!propia) return error(403, "Esta conversación no es tuya.");

  const pregunta: UIMessage = { id: turno.data.mensaje.id, role: "user", parts: [{ type: "text", text: texto }] };
  await guardarMensaje(conversacionId, pregunta);
  const mensajes = await listarMensajes(conversacionId, MAX_HISTORIAL);

  const { respuesta, terminado } = await responder({
    contexto: expediente,
    ambito: { tipo: "proyecto", modalidad: proyecto.modalidad },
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
