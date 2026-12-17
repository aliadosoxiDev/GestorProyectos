import { after } from "next/server";
import { z } from "zod";
import { asegurarConversacion } from "@/features/chat/data/asegurar-conversacion";
import { guardarMensaje } from "@/features/chat/data/guardar-mensaje";
import { listarMensajes } from "@/features/chat/data/listar-mensajes";
import { obtenerContexto } from "@/features/chat/data/obtener-contexto";
import { leerTurnoChat } from "@/features/chat/server/leer-turno";
import { MAX_HISTORIAL, prepararExpediente, responder } from "@/features/chat/server/responder";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";
import { requireUser } from "@/lib/auth";
import { flushTelemetria } from "@/lib/telemetria/langfuse";

// Excepción a "IA en Inngest": un chat necesita respuesta en vivo. Ver
// docs/decisiones/2026-12-chat-en-route-handler.md.
export const maxDuration = 300;

const error = (status: number, mensaje: string) => new Response(mensaje, { status });

export async function POST(req: Request, ctx: RouteContext<"/api/proyectos/[id]/chat">) {
  const usuario = await requireUser();
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return error(404, "Proyecto no encontrado.");

  const turno = await leerTurnoChat(req);
  if (!turno.ok) return turno.respuesta;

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

  const { conversacionId, pregunta, titulo, modelo, esfuerzo } = turno;
  const propia = await asegurarConversacion({
    id: conversacionId,
    proyectoId: id,
    usuarioId: usuario.id,
    titulo,
  });
  if (!propia) return error(403, "Esta conversación no es tuya.");

  await guardarMensaje(conversacionId, pregunta);
  const mensajes = await listarMensajes(conversacionId, MAX_HISTORIAL);

  const { respuesta, terminado } = await responder({
    contexto: expediente.mensaje,
    ambito: {
      tipo: "proyecto",
      textos: expediente.textos,
      sinTexto: expediente.sinTexto,
      grande: expediente.grande,
      documentos: proyecto.documentos,
      modalidad: proyecto.modalidad,
      estadoEtapa: {
        estadoProyecto: proyecto.estado,
        tieneDocumentos: proyecto.documentos.length > 0,
        estadoIdeacion: proyecto.ideaciones?.[0]?.estado ?? null,
        estadoEvaluacion: proyecto.evaluaciones?.[0]?.estado ?? null,
        estadoFormulacion: proyecto.formulaciones?.[0]?.estado ?? null,
      },
    },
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
