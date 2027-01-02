import { NonRetriableError } from "inngest";
import type { AccionMensajeFase, FaseHilo, MensajeFase } from "@/db/schema";
import { canalHiloFase } from "@/features/agentes/canal";
import { agregarMensajeFase } from "@/features/agentes/data/agregar-mensaje-fase";
import { anotarAccionMensaje } from "@/features/agentes/data/anotar-accion-mensaje";
import { listarMensajesHiloFase } from "@/features/agentes/data/listar-mensajes-hilo-fase";
import { obtenerUltimoMensajeFase } from "@/features/agentes/data/obtener-ultimo-mensaje-fase";
import { esperaConfirmacion, seLanzaAlGuardar } from "@/features/agentes/domain/propuestas";
import { historialParaHugo, respuestaGuardadaFase } from "@/features/agentes/mensajes";
import {
  RespuestaFaseCortadaError,
} from "@/features/agentes/server/conversar-fase";
import { leerAdjuntosNuevos } from "@/features/agentes/server/adjuntos-del-turno";
import { criteriosParaProyecto } from "@/features/criterios/server/contexto";
import { contestarEnEtapa } from "@/features/agentes/server/turno-etapa";
import { contestarEnIdeacion, type SalidaIdeacion } from "@/features/agentes/server/turno-ideacion";
import { lanzarAccionFase } from "@/features/agentes/server/lanzar-accion";
import { canalHiloIdea } from "@/features/ideacion/canal";
import { textoPantalla } from "@/features/proyectos/pantalla";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { textoDeFallo } from "../texto-de-fallo";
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
 * Hugo contesta lo que el equipo escribió en un hilo del proyecto. En
 * Ideación trabaja sobre la idea (`contestarEnIdeacion`) y desde Estructuración,
 * con las herramientas de las dos etapas que siguen. Lee el expediente, la
 * biblioteca e internet si hace falta y, si el equipo lo pide, deja lista la evaluación, que se lanza en otro paso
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
      const { fase, hiloId, mensajeId } = event.data.event.data as { fase: FaseHilo; hiloId: string; mensajeId: string };
      // Si el equipo ya escribió otra cosa o Hugo alcanzó a contestar, el aviso no aplica y no se agrega.
      await agregarMensajeFase({
        id: crypto.randomUUID(),
        hiloId,
        de: "hugo",
        texto: textoDeFallo(error.message),
        en: new Date().toISOString(),
        autor: null,
        respondeA: mensajeId,
        error: true,
        etapa: fase,
      });
    },
  },
  async ({ event, step }) => {
    const { proyectoId, fase, hiloId, mensajeId, modelo, esfuerzo, pantalla, conAdjuntos } = event.data;

    if (conAdjuntos) await step.run("leer-adjuntos", () => leerAdjuntosNuevos(hiloId));

    const respuesta = await step.run("responder", async () => {
      const mensajes = await listarMensajesHiloFase(hiloId);
      const hasta = mensajes.findIndex((m) => m.id === mensajeId);
      if (hasta === -1) throw new NonRetriableError(`El mensaje ${mensajeId} no está en el hilo`);
      const autor = mensajes[hasta].autor;
      const canal = canalHiloFase(hiloId);
      // La ficha de la idea muestra lo que Hugo reescribe: escucha el canal de esa versión.
      const ideacionId = mensajes[hasta].ideacionId ?? null;
      const canalFicha = ideacionId ? canalHiloIdea(ideacionId) : null;
      const avisarListo = async () => {
        await enVivo(() => inngest.realtime.publish(canal.listo, { mensajeId }));
        if (canalFicha) await enVivo(() => inngest.realtime.publish(canalFicha.listo, { mensajeId }));
      };

      // Un reintento después de guardar la respuesta la reusa: no se le pregunta otra vez al modelo.
      const previa = respuestaGuardadaFase(mensajes, mensajeId);
      if (previa) {
        await avisarListo();
        return {
          guardada: true,
          respuestaId: previa.id,
          accion: seLanzaAlGuardar(previa.accion) ? previa.accion : null,
          autor,
          recompilar: [...new Set((previa.edicion ?? []).flatMap((e) => (e.tipo === "capitulo" ? [e.formulacionId] : [])))],
          datosCambiados: (previa.edicion ?? []).some((e) => e.tipo === "modelo" || e.tipo === "presupuesto" || e.tipo === "armado"),
        };
      }
      // Detenida o ya contestada antes de que le llegara el turno: no se le pregunta al modelo.
      if (mensajes.at(-1)?.id !== mensajeId) {
        await avisarListo();
        return { guardada: false, respuestaId: null, accion: null, autor, recompilar: [], datosCambiados: false };
      }

      // Los criterios aprobados de la línea van con el contexto de la etapa, que se lee del caché.
      const criterios = await criteriosParaProyecto(proyectoId);
      const historial = historialParaHugo(mensajes.slice(0, hasta + 1));

      const detencion = vigilarDetencion(hiloId, mensajeId);
      try {
        const enVivoDelTurno = {
          eleccion: { modelo, esfuerzo },
          pantalla: textoPantalla(pantalla),
          alEscribir: (texto: string) => enVivo(() => inngest.realtime.publish(canal.texto, { mensajeId, texto })),
          alTrabajar: (pasos: string[]) => enVivo(() => inngest.realtime.publish(canal.trabajo, { mensajeId, pasos })),
          abortSignal: detencion.signal,
        };
        const contestar = async (): Promise<SalidaIdeacion | null> =>
          fase === "ideacion"
            ? contestarEnIdeacion({
                ...enVivoDelTurno,
                proyectoId,
                hiloId,
                mensajeId,
                ideacionId,
                historial,
                autor,
                criterios,
                alEditar: async (cambios) => {
                  if (canalFicha) await enVivo(() => inngest.realtime.publish(canalFicha.edicion, { mensajeId, cambios }));
                },
              })
            : contestarEnEtapa({ ...enVivoDelTurno, proyectoId, hiloId, mensajeId, fase, historial, criterios, autor });
        const salida = await contestar().catch((err: unknown) => {
          if (detencion.signal.aborted) return "detenida" as const;
          if (err instanceof RespuestaFaseCortadaError) throw new NonRetriableError(err.message);
          throw err;
        });
        if (!salida) throw new NonRetriableError(`El proyecto ${proyectoId} o su idea ya no existe`);
        if (salida === "detenida") {
          // El equipo la detuvo: el hilo ya tiene la respuesta detenida y no se lanza nada.
          await avisarListo();
          return { guardada: false, respuestaId: null, accion: null, autor, recompilar: [], datosCambiados: false };
        }

        const { accion, edicion } = salida;
        const respuestaId = crypto.randomUUID();
        const mensaje: MensajeFase = {
          id: respuestaId,
          hiloId,
          de: "hugo",
          texto: salida.texto,
          en: new Date().toISOString(),
          autor: null,
          respondeA: mensajeId,
          etapa: fase,
          ideacionId,
          ...salida.extra,
          ...(salida.opciones.length > 0 ? { opciones: salida.opciones } : {}),
          ...(salida.trabajo.pasos.length > 0 ? { trabajo: salida.trabajo } : {}),
          ...(accion ? { accion } : {}),
          ...(edicion.length > 0 ? { edicion } : {}),
        };
        const resultado = await agregarMensajeFase(mensaje, salida.idea);
        await avisarListo();
        const guardada = resultado === "agregado";
        // Los capítulos que cambió: su PDF se vuelve a armar. Si cambió el modelo o el presupuesto, el documento se pone al día.
        const recompilar = guardada ? [...new Set(edicion.flatMap((e) => (e.tipo === "capitulo" ? [e.formulacionId] : [])))] : [];
        const datosCambiados = guardada && edicion.some((e) => e.tipo === "modelo" || e.tipo === "presupuesto" || e.tipo === "armado");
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
      const resultado = await lanzarAccionFase({ proyectoId, hiloId, accion: accion as AccionMensajeFase, autor });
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
