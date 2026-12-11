import { NonRetriableError } from "inngest";
import type { CambioPerfil, MensajeIdea, PerfilIdea } from "@/db/schema";
import { pasoDelAjuste, respuestaGuardada } from "@/features/ideacion/conversacion";
import { ajusteDesdeCambios, aplicarCambios } from "@/features/ideacion/edicion";
import { anexarHallazgos } from "@/features/ideacion/trabajo-hilo";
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
 * una pregunta, responde en el hilo. Si es un cambio de redacción, reescribe
 * esos campos en la misma versión y se ven cambiar en vivo en la ficha. Si es
 * otro cambio concreto, deja la idea con ajustes pedidos (si estaba en
 * revisión) y lanza otra ideación basada en ella, que reusa su investigación.
 */
export const conversarIdeaFn = inngest.createFunction(
  {
    id: "conversar-idea",
    triggers: [ideacionMensaje],
    concurrency: { key: "event.data.ideacionId", limit: 1 },
    retries: 1,
    onFailure: async ({ event }) => {
      const { ideacionId, mensajeId } = event.data.event.data as { ideacionId: string; mensajeId: string };
      // Si el equipo ya escribió otra cosa o Hugo alcanzó a contestar, el aviso no aplica y no se agrega.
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
      const datos = { proyectoId: proyecto.id, autor: mensaje.autor, respuestas: ideacion.respuestas };

      // Un reintento después de guardar la respuesta la reusa: no se le pregunta otra vez al modelo.
      const previa = respuestaGuardada(ideacion.conversacion, mensajeId);
      if (previa) {
        await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
        const tipo = previa.edicion?.length ? "edicion" : previa.ajuste ? "ajuste" : "respuesta";
        return { tipo, ajuste: previa.ajuste, guardada: true, ...datos };
      }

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
          alEditar: (cambios) => enVivo(() => inngest.realtime.publish(canal.edicion, { mensajeId, cambios })),
          alTrabajar: (pasos) => enVivo(() => inngest.realtime.publish(canal.trabajo, { mensajeId, pasos })),
        });

        // Una edición se aplica en esta misma versión si sigue en revisión. Si
        // ya se aprobó, el cambio de redacción va como ajuste a otra versión.
        let texto = salida.texto;
        let ajuste = salida.tipo === "ajuste" ? salida.ajuste : null;
        let edicion: { perfil: PerfilIdea; cambios: CambioPerfil[] } | null = null;
        if (salida.tipo === "edicion") {
          const aplicada = aplicarCambios(ideacion.perfil, salida.cambios);
          if (ideacion.estado !== "esperando_revision") ajuste = ajusteDesdeCambios(salida.cambios);
          else if (aplicada.cambios.length > 0) edicion = aplicada;
          else texto += "\n\nNo pude aplicar el cambio en la ficha. Dime el texto exacto que debe quedar.";
        }

        // Las respuestas sugeridas solo van si Hugo no lanza otra versión: con un ajuste, el hilo espera la nueva idea.
        const opciones = salida.tipo !== "ajuste" && salida.opciones.length > 0 ? { opciones: salida.opciones } : {};
        // Lo que buscó y encontró va con el mensaje, y lo encontrado, también al informe de la investigación.
        const trabajo = {
          ...(salida.trabajo.pasos.length > 0 ? { trabajo: salida.trabajo } : {}),
          ...(salida.hallazgos.length > 0 ? { hallazgos: salida.hallazgos } : {}),
        };
        const informe = anexarHallazgos(ideacion.investigacion, salida.hallazgos);
        const investigacion = informe !== null && informe !== ideacion.investigacion ? informe : undefined;
        const responder = (extra: Pick<MensajeIdea, "ajuste" | "edicion" | "opciones">, perfil?: PerfilIdea) =>
          agregarMensajeIdea({
            ideacionId,
            respondeA: mensajeId,
            perfil,
            investigacion,
            mensaje: { id: crypto.randomUUID(), de: "hugo", texto, en: new Date().toISOString(), autor: null, ...extra, ...trabajo },
          });
        let guardada = edicion
          ? await responder({ ajuste: null, edicion: edicion.cambios, ...opciones }, edicion.perfil)
          : await responder(ajuste ? { ajuste } : { ajuste, ...opciones });
        // Si la idea se aprobó mientras Hugo escribía, la edición pasa a otra versión.
        if (!guardada && edicion && salida.tipo === "edicion") {
          ajuste = ajusteDesdeCambios(salida.cambios);
          guardada = await responder({ ajuste });
        }
        await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
        return { tipo: salida.tipo, ajuste, guardada, ...datos };
      } finally {
        // La telemetría no debe tumbar el paso: con la respuesta ya guardada, un reintento la repetiría.
        await flushTelemetria().catch((err) => console.warn("conversar-idea: no se pudo enviar la telemetría:", err));
      }
    });

    // Una respuesta tardía que se descartó no lanza su ajuste: el mensaje nuevo del equipo manda.
    if (!respuesta.guardada) return { ideacionId, tipo: respuesta.tipo, descartada: true };
    if (!respuesta.ajuste || !respuesta.autor) return { ideacionId, tipo: respuesta.tipo };
    const { ajuste, autor, proyectoId } = respuesta;

    const nueva = await step.run("lanzar-ajuste", async () => {
      if ((await obtenerEstadoProyecto(proyectoId)) !== "ideacion") return null;
      // La idea como está ahora: si mientras Hugo contestaba alguien lanzó otra
      // versión, no se abre una corrida paralela, y si la aprobaron, no se revisa.
      const paso = pasoDelAjuste(await obtenerUltimaIdeacion(proyectoId), ideacionId);
      if (!paso) return null;
      if (paso === "revisar") {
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
