import { NonRetriableError } from "inngest";
import type { MensajeIdea } from "@/db/schema";
import { mensajesParaHugo, pasoDelAjuste, respuestaGuardada } from "@/features/ideacion/conversacion";
import { ajusteDesdeCambios } from "@/features/ideacion/domain/edicion";
import { anexarHallazgos } from "@/features/ideacion/domain/hallazgos-hilo";
import { agregarMensajeHilo } from "@/features/ideacion/data/agregar-mensaje-hilo";
import { crearIdeacion } from "@/features/ideacion/data/crear-ideacion";
import { criteriosParaProyecto } from "@/features/criterios/server/contexto";
import { obtenerContextoConversacionIdea } from "@/features/ideacion/data/obtener-contexto-conversacion-idea";
import { obtenerIdeacion } from "@/features/ideacion/data/obtener-ideacion";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { obtenerUltimoMensajeHilo } from "@/features/ideacion/data/obtener-ultimo-mensaje-hilo";
import { registrarRevisionIdea } from "@/features/ideacion/data/registrar-revision-idea";
import {
  MENSAJE_RESPUESTA_CORTADA,
  RespuestaHiloCortadaError,
  responderEnHilo,
  type SalidaHilo,
} from "@/features/ideacion/server/conversar";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { textoPantalla } from "@/features/proyectos/pantalla";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { canalHiloIdea } from "@/features/ideacion/canal";
import { obtenerContextoSinIdea } from "@/features/ideacion/data/obtener-contexto-sin-idea";
import { contextoSinIdea, herramientasLecturaExpediente, INSTRUCCIONES_SIN_IDEA } from "@/features/ideacion/server/consultar-sin-idea";
import { RespuestaFaseCortadaError, responderEnFase } from "@/features/agentes/server/conversar-fase";
import { soloComunes } from "@/features/agentes/trabajo";
import type { EleccionModelo } from "@/features/conversaciones/schemas";
import { inngest } from "../client";
import { ideacionMensaje, ideacionSolicitada, turnoGuardado } from "../events";

/** Lo que se publica en vivo es un extra: si el canal falla, la respuesta igual se guarda. */
async function enVivo(publicar: () => Promise<void>) {
  try {
    await publicar();
  } catch (err) {
    console.warn("conversar-idea: no se pudo publicar en vivo:", err);
  }
}

/** Cada cuánto el turno mira si el equipo detuvo la respuesta. */
const INTERVALO_DETENER_MS = 2000;

/**
 * Corta el turno cuando el mensaje deja de esperar respuesta: el equipo la
 * detuvo (ver `detenerRespuestaHugo`) o ya tiene otra. Mira la base cada
 * `INTERVALO_DETENER_MS`. Si la consulta falla, sigue: detener es un extra.
 */
function vigilarDetencion(hiloId: string, mensajeId: string) {
  const corte = new AbortController();
  const reloj = setInterval(() => {
    obtenerUltimoMensajeHilo(hiloId)
      .then((ultimo) => {
        if (ultimo?.id !== mensajeId) corte.abort();
      })
      .catch((err) => console.warn("conversar-idea: no se pudo revisar si detuvieron la respuesta:", err));
  }, INTERVALO_DETENER_MS);
  return { signal: corte.signal, parar: () => clearInterval(reloj) };
}

/**
 * Contesta una pregunta de antes de idear con el motor de los hilos del
 * proyecto, solo con herramientas de lectura. Devuelve si la respuesta quedó
 * guardada: si el equipo la detuvo o escribió otra cosa, se descarta.
 */
async function responderSinIdea({
  proyectoId,
  hiloId,
  mensajeId,
  eleccion,
  pantalla,
}: {
  proyectoId: string;
  hiloId: string;
  mensajeId: string;
  eleccion: EleccionModelo;
  pantalla: string;
}): Promise<boolean> {
  const contexto = await obtenerContextoSinIdea(proyectoId, hiloId);
  if (!contexto) throw new NonRetriableError(`El proyecto ${proyectoId} no existe`);
  const { proyecto, documentos, mensajes } = contexto;
  const hasta = mensajes.findIndex((m) => m.id === mensajeId);
  if (hasta === -1) throw new NonRetriableError(`El mensaje ${mensajeId} no está en el hilo`);
  // Sin idea, el canal en vivo es el del hilo.
  const canal = canalHiloIdea(hiloId);
  if (respuestaGuardada(mensajes, mensajeId) || mensajes.at(-1)?.id !== mensajeId) {
    await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
    return Boolean(respuestaGuardada(mensajes, mensajeId));
  }

  const detencion = vigilarDetencion(hiloId, mensajeId);
  try {
    const salida = await responderEnFase({
      fase: "ideacion",
      hiloId,
      proyecto,
      instrucciones: INSTRUCCIONES_SIN_IDEA,
      contexto: await contextoSinIdea(proyecto, documentos, await criteriosParaProyecto(proyecto.id)),
      herramientas: herramientasLecturaExpediente(documentos),
      accion: () => null,
      historial: mensajesParaHugo(mensajes.slice(0, hasta + 1), null, new Map()),
      documentos: documentos.map((d) => d.nombre),
      expediente: documentos,
      puedeIdear: true,
      eleccion,
      pantalla,
      alEscribir: (texto) => enVivo(() => inngest.realtime.publish(canal.texto, { mensajeId, texto })),
      alTrabajar: (pasos) => enVivo(() => inngest.realtime.publish(canal.trabajo, { mensajeId, pasos })),
      abortSignal: detencion.signal,
    }).catch((err: unknown) => {
      if (detencion.signal.aborted) return null;
      // Con el mismo hilo y el mismo esfuerzo volvería a cortarse.
      if (err instanceof RespuestaFaseCortadaError) throw new NonRetriableError(MENSAJE_RESPUESTA_CORTADA);
      throw err;
    });
    if (!salida) {
      await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
      return false;
    }
    const pasos = soloComunes(salida.trabajo.pasos);
    const resultado = await agregarMensajeHilo({
      hiloId,
      ideacionId: null,
      mensaje: {
        id: crypto.randomUUID(),
        de: "hugo",
        texto: salida.texto,
        en: new Date().toISOString(),
        autor: null,
        respondeA: mensajeId,
        ajuste: null,
        ...(salida.opciones.length > 0 ? { opciones: salida.opciones } : {}),
        ...(pasos.length > 0 ? { trabajo: { pasos, paginas: salida.trabajo.paginas } } : {}),
      },
    });
    await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
    return resultado === "agregado";
  } finally {
    detencion.parar();
    await flushTelemetria().catch((err) => console.warn("conversar-idea: no se pudo enviar la telemetría:", err));
  }
}

/**
 * Hugo contesta lo que el equipo escribió en un hilo sobre una idea ya
 * propuesta. Los turnos de un proyecto van de a uno aunque lleguen de hilos
 * distintos: todos cambian la misma ficha. Si es
 * una pregunta, responde en el hilo, buscando lo que haga falta. Si es un
 * cambio dentro de la misma idea, cambia la ficha con editarFicha en la misma
 * versión (se ve cambiar en vivo) y puede pasarla por el validador. Si cambia
 * el proyecto, deja la idea con ajustes pedidos (si estaba en revisión) y lanza
 * otra ideación basada en ella, que reusa su investigación.
 */
export const conversarIdeaFn = inngest.createFunction(
  {
    id: "conversar-idea",
    triggers: [ideacionMensaje],
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    retries: 1,
    onFailure: async ({ event, error }) => {
      const { ideacionId, hiloId, mensajeId } = event.data.event.data as { ideacionId: string; hiloId: string; mensajeId: string };
      // Si el equipo ya escribió otra cosa o Hugo alcanzó a contestar, el aviso no aplica y no se agrega.
      await agregarMensajeHilo({
        hiloId,
        ideacionId,
        mensaje: {
          id: crypto.randomUUID(),
          de: "hugo",
          // El corte trae su propio aviso: qué pasó y cómo pedirlo para que quepa.
          texto: error.message === MENSAJE_RESPUESTA_CORTADA ? MENSAJE_RESPUESTA_CORTADA : "No pude contestar este mensaje. Escríbelo de nuevo.",
          en: new Date().toISOString(),
          autor: null,
          respondeA: mensajeId,
          ajuste: null,
          error: true,
        },
      });
    },
  },
  async ({ event, step }) => {
    const { ideacionId, proyectoId: delEvento, hiloId, mensajeId, modelo, esfuerzo } = event.data;
    const pantalla = textoPantalla(event.data.pantalla);
    const eleccion = { modelo, esfuerzo };

    // Antes de idear: Hugo contesta sobre el proyecto, el expediente y la norma, sin cambiar nada.
    if (ideacionId === null) {
      const guardada = await step.run("responder-sin-idea", () => responderSinIdea({ proyectoId: delEvento, hiloId, mensajeId, eleccion, pantalla }));
      if (guardada) await step.sendEvent("actualizar-memoria", turnoGuardado.create({ proyectoId: delEvento, hiloId, mensajeId }));
      return { ideacionId, tipo: "respuesta", descartada: !guardada };
    }

    const respuesta = await step.run("responder", async () => {
      const contexto = await obtenerContextoConversacionIdea(ideacionId, hiloId);
      if (!contexto) throw new NonRetriableError(`La ideación ${ideacionId} no existe o no tiene perfil`);
      const { ideacion, proyecto, anteriores, nombres, documentos, expediente, mensajes } = contexto;
      // El hilo hasta el mensaje que disparó esta corrida.
      const hasta = mensajes.findIndex((m) => m.id === mensajeId);
      if (hasta === -1) throw new NonRetriableError(`El mensaje ${mensajeId} no está en el hilo`);
      const mensaje = mensajes[hasta];
      const canal = canalHiloIdea(ideacionId);
      const datos = { proyectoId: proyecto.id, autor: mensaje.autor, respuestas: ideacion.respuestas };

      // Un reintento después de guardar la respuesta la reusa: no se le pregunta otra vez al modelo.
      const previa = respuestaGuardada(mensajes, mensajeId);
      if (previa) {
        await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
        const tipo = previa.edicion?.length ? "edicion" : previa.ajuste ? "ajuste" : "respuesta";
        return { tipo, ajuste: previa.ajuste, guardada: true, ...datos };
      }
      // Detenida o ya contestada antes de que le llegara el turno: no se le pregunta al modelo.
      if (mensajes.at(-1)?.id !== mensajeId) {
        await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
        return { tipo: "respuesta", ajuste: null, guardada: false, ...datos };
      }

      const detencion = vigilarDetencion(hiloId, mensajeId);
      try {
        const salida = await responderEnHilo({
          hiloId,
          proyecto,
          perfil: ideacion.perfil,
          editable: ideacion.estado === "esperando_revision",
          validacion: ideacion.validacion,
          perfilValidado: ideacion.perfilValidado,
          calculos: ideacion.calculos,
          investigacion: ideacion.investigacion,
          respuestas: ideacion.respuestas,
          documentos,
          expediente,
          historial: mensajesParaHugo(mensajes.slice(0, hasta + 1), ideacionId, nombres),
          anteriores,
          criterios: await criteriosParaProyecto(proyecto.id),
          eleccion,
          pantalla,
          alEscribir: (texto) => enVivo(() => inngest.realtime.publish(canal.texto, { mensajeId, texto })),
          alEditar: (cambios) => enVivo(() => inngest.realtime.publish(canal.edicion, { mensajeId, cambios })),
          alTrabajar: (pasos) => enVivo(() => inngest.realtime.publish(canal.trabajo, { mensajeId, pasos })),
          abortSignal: detencion.signal,
        }).catch((err: unknown) => {
          if (detencion.signal.aborted) return null;
          // Con el mismo hilo y el mismo esfuerzo volvería a cortarse.
          if (err instanceof RespuestaHiloCortadaError) throw new NonRetriableError(err.message);
          throw err;
        });
        if (!salida) {
          // El equipo la detuvo: el hilo ya tiene la respuesta detenida y la ficha queda como estaba.
          await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
          return { tipo: "respuesta", ajuste: null, guardada: false, ...datos };
        }

        let texto = salida.texto;
        let ajuste = salida.ajuste;
        // Las respuestas sugeridas solo van si Hugo no lanza otra versión: con un ajuste, el hilo espera la nueva idea.
        const opciones = !ajuste && salida.opciones.length > 0 ? { opciones: salida.opciones } : {};
        // Lo que buscó y encontró va con el mensaje, y lo encontrado, también al informe de la investigación.
        const trabajo = {
          ...(salida.trabajo.pasos.length > 0 ? { trabajo: salida.trabajo } : {}),
          ...(salida.hallazgos.length > 0 ? { hallazgos: salida.hallazgos } : {}),
        };
        const informe = anexarHallazgos(ideacion.investigacion, salida.hallazgos);
        const investigacion = informe !== null && informe !== ideacion.investigacion ? informe : undefined;
        const responder = (extra: Pick<MensajeIdea, "ajuste" | "edicion" | "opciones" | "validacion">, ficha?: SalidaHilo["ficha"]) =>
          agregarMensajeHilo({
            hiloId,
            ideacionId,
            perfil: ficha ? { base: ideacion.perfil, nuevo: ficha.perfil } : undefined,
            validacion: extra.validacion && salida.perfilValidado ? { dictamen: extra.validacion.dictamen, perfil: salida.perfilValidado } : undefined,
            investigacion,
            calculos: salida.calculos ?? undefined,
            mensaje: {
              id: crypto.randomUUID(),
              de: "hugo",
              texto,
              en: new Date().toISOString(),
              autor: null,
              respondeA: mensajeId,
              ...extra,
              ...trabajo,
            },
          });

        // La ficha editada (y el dictamen, si validó) se guarda con la respuesta, solo si la idea sigue en
        // revisión y nadie la cambió desde otro hilo mientras Hugo contestaba.
        const { ficha, validacion } = salida;
        const edicion = ficha && ficha.cambios.length > 0 ? { edicion: ficha.cambios } : {};
        let resultado = ficha
          ? await responder({ ajuste, ...edicion, ...(validacion ? { validacion } : {}), ...opciones }, ficha)
          : await responder({ ajuste, ...opciones });
        if (resultado === "ficha-cambio" && ficha && ficha.cambios.length > 0 && !ajuste) {
          if ((await obtenerIdeacion(ideacionId))?.estado === "esperando_revision") {
            // La ficha cambió por debajo: los cambios no se aplican sobre algo que Hugo no leyó.
            texto += "\n\nLa ficha cambió mientras te contestaba, así que no apliqué estos cambios. Pídemelo de nuevo y los hago sobre la ficha como está ahora.";
            resultado = await responder({ ajuste });
          } else {
            // Si la idea se aprobó mientras Hugo la cambiaba, los cambios pasan a otra versión.
            ajuste = ajusteDesdeCambios(ficha.cambios);
            texto += "\n\nLa idea se aprobó mientras hacía el cambio, así que preparo otra versión con él.";
            resultado = await responder({ ajuste });
          }
        }
        const guardada = resultado === "agregado";
        await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
        return { tipo: ajuste ? "ajuste" : salida.ficha?.cambios.length ? "edicion" : "respuesta", ajuste, guardada, ...datos };
      } finally {
        detencion.parar();
        // La telemetría no debe tumbar el paso: con la respuesta ya guardada, un reintento la repetiría.
        await flushTelemetria().catch((err) => console.warn("conversar-idea: no se pudo enviar la telemetría:", err));
      }
    });

    // Una respuesta tardía que se descartó no lanza su ajuste: el mensaje nuevo del equipo manda.
    if (!respuesta.guardada) return { ideacionId, tipo: respuesta.tipo, descartada: true };
    await step.sendEvent("actualizar-memoria", turnoGuardado.create({ proyectoId: respuesta.proyectoId, hiloId, mensajeId }));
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
      return crearIdeacion({
        proyectoId,
        iniciadaPor: autor,
        indicaciones: ajuste,
        basadaEn: ideacionId,
        respuestas: respuesta.respuestas,
        origen: "hilo",
        hiloId,
      });
    });
    if (!nueva) {
      // Hugo ya dijo que prepararía otra versión: el hilo aclara que no la lanzó.
      await step.run("avisar-ajuste-no-lanzado", () =>
        agregarMensajeHilo({
          hiloId,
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
