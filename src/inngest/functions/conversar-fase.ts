import { NonRetriableError } from "inngest";
import type { AccionMensajeFase } from "@/db/schema";
import { canalHiloFase } from "@/features/agentes/canal";
import { agregarMensajeFase } from "@/features/agentes/data/agregar-mensaje-fase";
import { anotarAccionMensaje } from "@/features/agentes/data/anotar-accion-mensaje";
import { listarMensajesProyecto } from "@/features/agentes/data/listar-mensajes-proyecto";
import { listarMensajesHiloFase } from "@/features/agentes/data/listar-mensajes-hilo-fase";
import { obtenerContextoFase } from "@/features/agentes/data/obtener-contexto-fase";
import { obtenerUltimoMensajeFase } from "@/features/agentes/data/obtener-ultimo-mensaje-fase";
import { cambiosVigentes, registroEdiciones } from "@/features/agentes/domain/edicion";
import { motivoProyectoCerrado, type FaseAgente } from "@/features/agentes/domain/fases";
import { esperaConfirmacion, seLanzaAlGuardar } from "@/features/agentes/domain/propuestas";
import { historialParaHugo, respuestaGuardadaFase } from "@/features/agentes/mensajes";
import { contextoProyecto, herramientasProyecto, instruccionesProyecto } from "@/features/agentes/server/agente-proyecto";
import {
  MENSAJE_RESPUESTA_CORTADA_FASE,
  RespuestaFaseCortadaError,
  registroAccion,
  responderEnFase,
} from "@/features/agentes/server/conversar-fase";
import { criteriosParaProyecto } from "@/features/criterios/server/contexto";
import { lanzarAccionFase } from "@/features/agentes/server/lanzar-accion";
import { textoPantalla } from "@/features/proyectos/pantalla";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { datosProyectoCambiados, faseMensaje, formulacionEditada, turnoGuardado } from "../events";

/** Lo que se publica en vivo es un extra: si el canal falla, la respuesta igual se guarda. */
async function enVivo(publicar: () => Promise<void>) {
  try {
    await publicar();
  } catch (err) {
    console.warn("conversar-fase: no se pudo publicar en vivo:", err);
  }
}

/** Cada cuánto el turno mira si el equipo detuvo la respuesta. */
const INTERVALO_DETENER_MS = 2000;

/** Corta el turno cuando el mensaje deja de esperar respuesta: el equipo la detuvo o ya tiene otra. */
function vigilarDetencion(hiloId: string, mensajeId: string) {
  const corte = new AbortController();
  const reloj = setInterval(() => {
    obtenerUltimoMensajeFase(hiloId)
      .then((ultimo) => {
        if (ultimo?.id !== mensajeId) corte.abort();
      })
      .catch((err) => console.warn("conversar-fase: no se pudo revisar si detuvieron la respuesta:", err));
  }, INTERVALO_DETENER_MS);
  return { signal: corte.signal, parar: () => clearInterval(reloj) };
}

/**
 * Hugo contesta lo que el equipo escribió en un hilo de Estructuración o
 * Formulación, con las herramientas de las dos etapas. Lee el expediente, la biblioteca e internet si hace falta y, si
 * el equipo lo pide, deja lista la evaluación, que se lanza en otro paso
 * después de guardar la respuesta, o propone trabajo largo o un compromiso
 * con una tarjeta que una persona confirma en el hilo. Los turnos de un
 * proyecto van de a uno.
 */
export const conversarFaseFn = inngest.createFunction(
  {
    id: "conversar-fase",
    triggers: [faseMensaje],
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    retries: 1,
    onFailure: async ({ event, error }) => {
      const { fase, hiloId, mensajeId } = event.data.event.data as { fase: FaseAgente; hiloId: string; mensajeId: string };
      // Si el equipo ya escribió otra cosa o Hugo alcanzó a contestar, el aviso no aplica y no se agrega.
      await agregarMensajeFase({
        id: crypto.randomUUID(),
        hiloId,
        de: "hugo",
        texto: error.message === MENSAJE_RESPUESTA_CORTADA_FASE ? MENSAJE_RESPUESTA_CORTADA_FASE : "No pude contestar este mensaje. Escríbelo de nuevo.",
        en: new Date().toISOString(),
        autor: null,
        respondeA: mensajeId,
        error: true,
        etapa: fase,
      });
    },
  },
  async ({ event, step }) => {
    const { proyectoId, fase, hiloId, mensajeId, modelo, esfuerzo, pantalla } = event.data;

    const respuesta = await step.run("responder", async () => {
      const mensajes = await listarMensajesHiloFase(hiloId);
      const hasta = mensajes.findIndex((m) => m.id === mensajeId);
      if (hasta === -1) throw new NonRetriableError(`El mensaje ${mensajeId} no está en el hilo`);
      const autor = mensajes[hasta].autor;
      const canal = canalHiloFase(hiloId);

      // Un reintento después de guardar la respuesta la reusa: no se le pregunta otra vez al modelo.
      const previa = respuestaGuardadaFase(mensajes, mensajeId);
      if (previa) {
        await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
        return {
          guardada: true,
          respuestaId: previa.id,
          accion: seLanzaAlGuardar(previa.accion) ? previa.accion : null,
          autor,
          recompilar: [...new Set((previa.edicion ?? []).flatMap((e) => (e.tipo === "capitulo" ? [e.formulacionId] : [])))],
          datosCambiados: (previa.edicion ?? []).some((e) => e.tipo === "modelo" || e.tipo === "presupuesto"),
        };
      }
      // Detenida o ya contestada antes de que le llegara el turno: no se le pregunta al modelo.
      if (mensajes.at(-1)?.id !== mensajeId) {
        await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
        return { guardada: false, respuestaId: null, accion: null, autor, recompilar: [], datosCambiados: false };
      }

      const contexto = await obtenerContextoFase(proyectoId);
      if (!contexto) throw new NonRetriableError(`El proyecto ${proyectoId} no existe`);
      // Hugo tiene todas sus herramientas en cualquier hilo: cada una revisa si su artefacto se puede cambiar.
      const registro = registroAccion();
      const ediciones = registroEdiciones();
      // Lo que Hugo ya cambió desde cualquier hilo del proyecto y nadie deshizo: el dictamen o la evaluación no lo vieron.
      const delProyecto = await listarMensajesProyecto(proyectoId);
      const agente = {
        instrucciones: instruccionesProyecto(fase),
        contexto: await contextoProyecto({
          fase,
          contexto,
          corregidos: contexto.evaluacion ? cambiosVigentes(delProyecto, { evaluacionId: contexto.evaluacion.id }) : [],
          cambiados: contexto.formulacion ? cambiosVigentes(delProyecto, { formulacionId: contexto.formulacion.id }) : [],
        }),
        herramientas: herramientasProyecto(contexto, registro, ediciones, autor),
      };

      // Los criterios aprobados de la línea van con el contexto de la etapa, que se lee del caché.
      const criterios = await criteriosParaProyecto(proyectoId);
      if (criterios) agente.contexto = `${agente.contexto}\n\n${criterios}`;

      const detencion = vigilarDetencion(hiloId, mensajeId);
      try {
        const salida = await responderEnFase({
          hiloId,
          fase,
          proyecto: contexto.proyecto,
          ...agente,
          accion: registro.actual,
          historial: historialParaHugo(mensajes.slice(0, hasta + 1)),
          documentos: contexto.documentos.map((d) => d.nombre),
          expediente: contexto.documentos,
          eleccion: { modelo, esfuerzo },
          pantalla: textoPantalla(pantalla),
          alEscribir: (texto) => enVivo(() => inngest.realtime.publish(canal.texto, { mensajeId, texto })),
          alTrabajar: (pasos) => enVivo(() => inngest.realtime.publish(canal.trabajo, { mensajeId, pasos })),
          abortSignal: detencion.signal,
        }).catch((err: unknown) => {
          if (detencion.signal.aborted) return null;
          if (err instanceof RespuestaFaseCortadaError) throw new NonRetriableError(err.message);
          throw err;
        });
        if (!salida) {
          // El equipo la detuvo: el hilo ya tiene la respuesta detenida y no se lanza nada.
          await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
          return { guardada: false, respuestaId: null, accion: null, autor, recompilar: [], datosCambiados: false };
        }

        // Con el proyecto listo o radicado no se guarda ninguna acción ni cambio, aunque una herramienta lo dejara pasar.
        const abierta = !motivoProyectoCerrado(contexto.proyecto.estado);
        const accion = salida.accion && abierta ? salida.accion : null;
        const edicion = abierta ? ediciones.todas() : [];
        const respuestaId = crypto.randomUUID();
        const resultado = await agregarMensajeFase({
          id: respuestaId,
          hiloId,
          de: "hugo",
          texto: salida.texto,
          en: new Date().toISOString(),
          autor: null,
          respondeA: mensajeId,
          etapa: fase,
          ...(salida.opciones.length > 0 ? { opciones: salida.opciones } : {}),
          ...(salida.trabajo.pasos.length > 0 ? { trabajo: salida.trabajo } : {}),
          ...(accion ? { accion } : {}),
          ...(edicion.length > 0 ? { edicion } : {}),
        });
        await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
        const guardada = resultado === "agregado";
        // Los capítulos que cambió: su PDF se vuelve a armar. Si cambió el modelo o el presupuesto, el documento se pone al día.
        const recompilar = guardada ? [...new Set(edicion.flatMap((e) => (e.tipo === "capitulo" ? [e.formulacionId] : [])))] : [];
        const datosCambiados = guardada && edicion.some((e) => e.tipo === "modelo" || e.tipo === "presupuesto");
        return { guardada, respuestaId, accion, autor, recompilar, datosCambiados };
      } finally {
        detencion.parar();
        // La telemetría no debe tumbar el paso: con la respuesta ya guardada, un reintento la repetiría.
        await flushTelemetria().catch((err) => console.warn("conversar-fase: no se pudo enviar la telemetría:", err));
      }
    });

    if (respuesta.guardada) {
      await step.sendEvent("actualizar-memoria", turnoGuardado.create({ proyectoId, hiloId, mensajeId }));
    }
    const recompilar = respuesta.recompilar.filter((id): id is string => typeof id === "string");
    if (recompilar.length > 0) {
      await step.sendEvent(
        "recompilar-pdf",
        recompilar.map((formulacionId) => formulacionEditada.create({ formulacionId })),
      );
    }
    if (respuesta.datosCambiados) await step.sendEvent("datos-cambiados", datosProyectoCambiados.create({ proyectoId }));

    // Una respuesta descartada (el equipo escribió otra cosa) no lanza su acción.
    const { accion, autor, respuestaId } = respuesta;
    if (!respuesta.guardada || !accion || !autor || !respuestaId) return { fase, guardada: respuesta.guardada, accion: null };
    // Con tarjeta de propuesta la lanza quien la confirme en el hilo (`confirmarPropuestaDeHugo`).
    if (esperaConfirmacion(accion as AccionMensajeFase)) return { fase, guardada: true, accion: accion.tipo, propuesta: true };

    const lanzada = await step.run("lanzar-accion", async () => {
      const resultado = await lanzarAccionFase({ proyectoId, accion: accion as AccionMensajeFase, autor });
      await anotarAccionMensaje(respuestaId, {
        ...(accion as AccionMensajeFase),
        lanzada: resultado.lanzada,
        ...(resultado.lanzada ? {} : { motivo: resultado.motivo }),
      });
      return resultado;
    });
    return { fase, guardada: true, accion: accion.tipo, ...lanzada };
  },
);
