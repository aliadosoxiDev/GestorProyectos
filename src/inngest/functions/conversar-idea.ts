import { NonRetriableError } from "inngest";
import { agregarMensajeIdea } from "@/features/ideacion/data/agregar-mensaje-idea";
import { crearIdeacion } from "@/features/ideacion/data/crear-ideacion";
import { obtenerContextoConversacionIdea } from "@/features/ideacion/data/obtener-contexto-conversacion-idea";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { registrarRevisionIdea } from "@/features/ideacion/data/registrar-revision-idea";
import { responderEnHilo } from "@/features/ideacion/server/conversar";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { canalHiloIdea } from "@/features/ideacion/canal";
import { inngest } from "../client";
import { ideacionMensaje, ideacionSolicitada } from "../events";

/** Lo que se publica en vivo es un extra: si el canal falla, la respuesta igual se guarda. */
async function enVivo(publicar: () => Promise<void>) {
  try {
    await publicar();
  } catch (err) {
    console.warn("conversar-idea: no se pudo publicar en vivo:", err);
  }
}

/**
 * Hugo contesta lo que el equipo escribió sobre una idea ya propuesta. Si es
 * una pregunta, responde en el hilo. Si es un cambio concreto, deja la idea con
 * ajustes pedidos (si estaba en revisión) y lanza otra ideación basada en ella,
 * que reusa su investigación.
 */
export const conversarIdeaFn = inngest.createFunction(
  {
    id: "conversar-idea",
    triggers: [ideacionMensaje],
    concurrency: { key: "event.data.ideacionId", limit: 1 },
    retries: 1,
    onFailure: async ({ event }) => {
      const { ideacionId, mensajeId } = event.data.event.data as { ideacionId: string; mensajeId: string };
      // Si el equipo ya escribió otra cosa, el aviso no aplica y no se agrega.
      await agregarMensajeIdea({
        ideacionId,
        respondeA: mensajeId,
        mensaje: {
          id: crypto.randomUUID(),
          de: "hugo",
          texto: "No pude contestar este mensaje. Escríbelo de nuevo.",
          en: new Date().toISOString(),
          autor: null,
          ajuste: null,
          error: true,
        },
      });
    },
  },
  async ({ event, step }) => {
    const { ideacionId, mensajeId, modelo, esfuerzo } = event.data;
    const eleccion = { modelo, esfuerzo };

    const respuesta = await step.run("responder", async () => {
      const contexto = await obtenerContextoConversacionIdea(ideacionId);
      if (!contexto) throw new NonRetriableError(`La ideación ${ideacionId} no existe o no tiene perfil`);
      const { ideacion, proyecto, anteriores } = contexto;
      // La conversación hasta el mensaje que disparó esta corrida.
      const hasta = ideacion.conversacion.findIndex((m) => m.id === mensajeId);
      if (hasta === -1) throw new NonRetriableError(`El mensaje ${mensajeId} no está en el hilo`);
      const mensaje = ideacion.conversacion[hasta];
      const canal = canalHiloIdea(ideacionId);

      try {
        const salida = await responderEnHilo({
          proyecto,
          perfil: ideacion.perfil,
          validacion: ideacion.validacion,
          investigacion: ideacion.investigacion,
          respuestas: ideacion.respuestas,
          conversacion: ideacion.conversacion.slice(0, hasta + 1),
          anteriores,
          eleccion,
          alEscribir: (texto) => enVivo(() => inngest.realtime.publish(canal.texto, { mensajeId, texto })),
        });
        const guardada = await agregarMensajeIdea({
          ideacionId,
          respondeA: mensajeId,
          mensaje: {
            id: crypto.randomUUID(),
            de: "hugo",
            texto: salida.texto,
            en: new Date().toISOString(),
            autor: null,
            ajuste: salida.ajuste,
          },
        });
        await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
        return { ...salida, guardada, proyectoId: proyecto.id, autor: mensaje.autor, estado: ideacion.estado, respuestas: ideacion.respuestas };
      } finally {
        await flushTelemetria();
      }
    });

    // Una respuesta tardía que se descartó no lanza su ajuste: el mensaje nuevo del equipo manda.
    if (!respuesta.guardada) return { ideacionId, tipo: respuesta.tipo, descartada: true };
    if (!respuesta.ajuste || !respuesta.autor) return { ideacionId, tipo: respuesta.tipo };
    const { ajuste, autor, proyectoId } = respuesta;

    const nueva = await step.run("lanzar-ajuste", async () => {
      if ((await obtenerEstadoProyecto(proyectoId)) !== "ideacion") return null;
      // Si mientras Hugo contestaba alguien lanzó otra versión, no se abre una corrida paralela.
      if ((await obtenerUltimaIdeacion(proyectoId))?.id !== ideacionId) return null;
      if (respuesta.estado === "esperando_revision") {
        const registrada = await registrarRevisionIdea({ ideacionId, aprobada: false, comentario: ajuste, revisorId: autor });
        if (!registrada) return null;
      }
      return crearIdeacion({ proyectoId, iniciadaPor: autor, indicaciones: ajuste, basadaEn: ideacionId, respuestas: respuesta.respuestas, origen: "hilo" });
    });
    if (!nueva) {
      // Hugo ya dijo que prepararía otra versión: el hilo aclara que no la lanzó.
      await step.run("avisar-ajuste-no-lanzado", () =>
        agregarMensajeIdea({
          ideacionId,
          mensaje: {
            id: crypto.randomUUID(),
            de: "hugo",
            texto: "No preparé la nueva versión porque la idea cambió mientras te contestaba. Revisa la versión actual.",
            en: new Date().toISOString(),
            autor: null,
            ajuste: null,
            error: true,
          },
        }),
      );
      return { ideacionId, tipo: "ajuste", lanzada: false };
    }

    await step.sendEvent("solicitar-ideacion", ideacionSolicitada.create({ ideacionId: nueva.id, proyectoId, ...eleccion }));
    return { ideacionId, tipo: "ajuste", lanzada: true };
  },
);
