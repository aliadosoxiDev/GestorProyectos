import { NonRetriableError } from "inngest";
import type { EventoIdea, PerfilIdea, ValidacionIdea } from "@/db/schema";
import { preferenciasProyecto } from "@/features/conversaciones/server/preferencias";
import { criteriosParaProyecto } from "@/features/criterios/server/contexto";
import { guardarAvance } from "@/features/ideacion/data/guardar-avance";
import { recuperarAvance } from "@/features/ideacion/data/recuperar-avance";
import { textoConversacionPrevia } from "@/features/ideacion/conversacion";
import { claveInvestigacion } from "@/features/ideacion/server/avances";
import { anotarTrazaIdea } from "@/features/ideacion/data/anotar-traza-idea";
import { avanzarIdeacion } from "@/features/ideacion/data/avanzar-ideacion";
import { guardarPreguntasIdea } from "@/features/ideacion/data/guardar-preguntas-idea";
import { guardarIdea, type ConsumoIdeacion } from "@/features/ideacion/data/guardar-idea";
import { marcarIdeacionFallida } from "@/features/ideacion/data/marcar-ideacion-fallida";
import { obtenerInsumosIdeacion } from "@/features/ideacion/data/obtener-insumos-ideacion";
import { ValidacionCortadaError, validarPerfil } from "@/features/ideacion/server/agente-validador";
import { IdeaCortadaError, idearPerfil, type LecturaPrevia } from "@/features/ideacion/server/agente-ideador";
import { repararForma } from "@/features/ideacion/server/reparar-forma";
import { obtenerAlcanceConfirmado } from "@/features/alcance/data/obtener-alcance-confirmado";
import { fallasDeAlcance } from "@/features/ideacion/domain/alcance-idea";
import { corregirCitasConExpediente } from "@/features/ideacion/server/cotejo-expediente";
import { faltaExtraer, sinCopias } from "@/features/ideacion/domain/lectura";
import { investigarTerritorio } from "@/features/ideacion/server/investigar";
import { fallasDeForma, normalizarPerfil, revisarForma } from "@/features/ideacion/domain/forma";
import { sumarCalculos } from "@/features/ideacion/domain/calculos";
import type { DictamenAnterior } from "@/features/ideacion/domain/dictamen-anterior";
import { convieneCorregir, dictamen, MAX_RONDAS, textoObservaciones } from "@/features/ideacion/domain/validacion";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";
import { avanceWorker, type AvanceWorker } from "@/lib/ai/models";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { env } from "@/env";
import { obtenerCarpetaDrive } from "@/features/expediente/data/obtener-carpeta-drive";
import { copiandoPorPrimeraVez } from "@/features/expediente/domain/drive";
import { canalCorridaIdea } from "@/features/ideacion/canal";
import { inngest } from "../client";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { documentoRegistrado, ideacionCancelada, ideacionRespondida, ideacionSolicitada } from "../events";

/** Cuánto espera Hugo las respuestas del equipo antes de dar la ideación por vencida. */
const ESPERA_RESPUESTAS = "7d";

/**
 * Espera a que el expediente tenga su texto: hasta 20 minutos, revisando cada
 * 15 segundos. Un expediente de 222 archivos tomó 9 minutos y medio.
 */
const PAUSA_EXPEDIENTE = "15s";
const MAX_REVISIONES_EXPEDIENTE = 80;
/** Revisiones seguidas sin avance (2 minutos) tras las que se vuelve a pedir la extracción de lo que falta. */
const REVISIONES_SIN_AVANCE = 8;

/** Cada cuánto se le pregunta al worker local cómo va mientras el ideador trabaja. */
const INTERVALO_AVANCE_MS = 3000;

/**
 * Publica cada `INTERVALO_AVANCE_MS` cómo va el worker local: leer el prompt y
 * razonar le toma minutos sin escribir nada visible. Devuelve con qué parar.
 * Con Claude o DeepInfra no hace nada: no informan su avance.
 */
function vigilarAvance(publicar: (avance: AvanceWorker) => Promise<unknown>): () => void {
  if (env.IA_PROVEEDOR !== "local") return () => {};
  let vivo = true;
  void (async () => {
    while (vivo) {
      const avance = await avanceWorker();
      if (avance && vivo) await publicar(avance);
      await new Promise((r) => setTimeout(r, INTERVALO_AVANCE_MS));
    }
  })();
  return () => {
    vivo = false;
  };
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type Uso = Omit<ConsumoIdeacion, "busquedasWeb">;
type Idea = Awaited<ReturnType<typeof idearPerfil>>;
type Revision = Awaited<ReturnType<typeof validarPerfil>>;

/**
 * Agente de ideación con validador:
 *   investigación en internet (o la de la idea anterior, si es un ajuste) →
 *   espera del texto del expediente, si aún se está extrayendo →
 *   ideador (consulta el expediente con herramientas, y puede preguntar al
 *   equipo y esperar sus respuestas) → revisión de forma por código (un campo
 *   mal llenado se reescribe con una llamada corta) → validador → (si no pasa,
 *   el ideador corrige con sus observaciones, una vez) → revisión humana.
 *   Después de la primera lectura, cada propuesta sigue desde las notas de la
 *   anterior y consulta solo lo que piden las respuestas o las observaciones.
 *
 * Cada `step.run` es durable: si un paso falla, Inngest reintenta solo ese y
 * no vuelve a pagar las búsquedas ni las rondas ya hechas. La revisión humana
 * no espera aquí: la registra la Server Action, y pedir ajustes lanza otra
 * ideación basada en esta.
 */
export const idearProyectoFn = inngest.createFunction(
  {
    id: "idear-proyecto",
    triggers: [ideacionSolicitada],
    cancelOn: [{ event: ideacionCancelada, match: "data.ideacionId" }],
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    onFailure: async ({ event, error }) => {
      const { ideacionId } = event.data.event.data as { ideacionId: string };
      await marcarIdeacionFallida({ ideacionId, error: error.message });
    },
  },
  async ({ event, step }) => {
    const { ideacionId, proyectoId, reintentoDe } = event.data;
    const preferencias = await step.run("preferencias-proyecto", () => preferenciasProyecto(proyectoId));
    // Los criterios aprobados de la línea del proyecto: se fijan al empezar, como las preferencias.
    const criterios = await step.run("criterios-linea", () => criteriosParaProyecto(proyectoId));
    // El alcance también se fija: si cambia durante la corrida, la idea queda marcada como anterior.
    const alcance = await step.run("alcance-vigente", () => obtenerAlcanceConfirmado(proyectoId));
    // Modelo y esfuerzo para el ideador. Al responder las preguntas el equipo puede cambiarlos.
    let eleccion = { modelo: event.data.modelo, esfuerzo: event.data.esfuerzo };

    // Si la ideación ya no está trabajando (se canceló o se dio por vencida), la corrida para.
    const avanzar = async (valores: Omit<Parameters<typeof avanzarIdeacion>[0], "ideacionId">) => {
      if (!(await avanzarIdeacion({ ideacionId, ...valores }))) {
        throw new NonRetriableError(`La ideación ${ideacionId} ya no está en proceso`);
      }
    };

    /** Deja en la traza lo que acaba de hacer el agente, para que el equipo lo vea. */
    const anotar = (...eventos: DistributiveOmit<EventoIdea, "en">[]) => {
      const en = new Date().toISOString();
      return anotarTrazaIdea({ ideacionId, eventos: eventos.map((e) => ({ ...e, en }) as EventoIdea) });
    };

    const insumos = async () => {
      const datos = await obtenerInsumosIdeacion(ideacionId);
      if (!datos) throw new NonRetriableError(`La ideación ${ideacionId} o su proyecto no existen`);
      return { ...datos, indicaciones: [preferencias, criterios, textoConversacionPrevia(datos.conversacion), datos.indicaciones && `Indicaciones al idear:\n${datos.indicaciones}`].filter(Boolean).join("\n\n") || null };
    };

    const investigacion = await step.run("investigar", async () => {
      const datos = await insumos();
      const { proyecto, documentos, indicaciones } = datos;
      const clave = claveInvestigacion(datos);
      const previo = reintentoDe ? await recuperarAvance(proyectoId, clave) : null;
      const investigacionAnterior = datos.investigacionAnterior ?? (previo?.investigacion ? {
        informe: previo.investigacion,
        paginas: previo.traza.flatMap((e) => e.tipo === "investigacion" ? e.paginas : []),
      } : null);

      // Un ajuste parte de una idea ya investigada: reusa ese informe en vez de volver a pagar las búsquedas.
      if (investigacionAnterior) {
        await anotar({
          tipo: "investigacion",
          consultas: [],
          paginas: investigacionAnterior.paginas,
          hallazgos: investigacionAnterior.informe.trim().length > 0,
          reutilizada: true,
        });
        await avanzar({ estado: "ideando", investigacion: investigacionAnterior.informe });
        if (previo) await guardarAvance(ideacionId, clave, null);
        return {
          informe: investigacionAnterior.informe,
          fuentes: investigacionAnterior.paginas,
          busquedas: 0,
          consultas: [],
          usage: { entrada: 0, salida: 0, cacheLectura: 0, cacheEscritura: 0 },
        };
      }

      await avanzar({ estado: "investigando" });
      try {
        const resultado = await investigarTerritorio(proyecto, { indicaciones, documentos: sinCopias(documentos).unicos.map((d) => d.nombre) });
        if (resultado) {
          await anotar({
            tipo: "investigacion",
            consultas: resultado.consultas,
            paginas: resultado.fuentes,
            hallazgos: resultado.informe.trim().length > 0,
          });
        }
        await avanzar({ estado: "ideando", investigacion: resultado?.informe || null });
        if (resultado?.informe) await guardarAvance(ideacionId, clave, null);
        return resultado;
      } finally {
        await flushTelemetria();
      }
    });

    // Recién subido, un expediente grande tarda minutos en tener su texto. Sin
    // esta espera Hugo proponía el perfil sin ver la mayoría de los archivos.
    let pendientesAntes = Infinity;
    let sinAvance = 0;
    let repedido = false;
    for (let i = 0; i < MAX_REVISIONES_EXPEDIENTE; i++) {
      const repedir = !repedido && sinAvance >= REVISIONES_SIN_AVANCE;
      const { pendientes, llegando, porPedir } = await step.run(`revisar-expediente-${i}`, async () => {
        // También renueva la fecha de avance, para que la espera no se dé por vencida.
        await avanzar({ estado: "ideando" });
        const documentos = (await insumos()).documentos.filter((d) => !d.referencia);
        const faltan = documentos.filter((d) => faltaExtraer(d, VERSION_EXTRACCION));
        await inngest.realtime
          .publish(canalCorridaIdea(ideacionId).extraccion, { listos: documentos.length - faltan.length, total: documentos.length })
          .catch((err: unknown) => console.warn("idear-proyecto: no se pudo publicar en vivo:", err));
        // Un texto de un extractor anterior no tiene extracción en cola: se pide de una vez.
        const pedir = repedir ? faltan : i === 0 ? faltan.filter((d) => d.texto) : [];
        // Entre una tanda de Drive y la siguiente todo puede tener texto, y aun así faltan archivos por llegar.
        const llegando = faltan.length === 0 && copiandoPorPrimeraVez(await obtenerCarpetaDrive(proyectoId));
        return { pendientes: faltan.length, llegando, porPedir: pedir.map((d) => d.versionId) };
      });
      if (pendientes === 0 && !llegando) break;
      if (porPedir.length > 0) {
        await step.sendEvent(`pedir-extraccion-${i}`, porPedir.map((versionId) => documentoRegistrado.create({ versionId })));
      }
      if (repedir) repedido = true;
      sinAvance = llegando || pendientes < pendientesAntes ? 0 : sinAvance + 1;
      pendientesAntes = pendientes;
      await step.sleep(`esperar-expediente-${i}`, PAUSA_EXPEDIENTE);
    }

    const usos: Uso[] = investigacion ? [investigacion.usage] : [];

    /** Lo que deja una propuesta para la siguiente: sus notas y lo que consultó. */
    // Una corrida que empezó antes de guardar notas no trae `notas`: esa relee el expediente.
    const lecturaDe = (idea: Idea): LecturaPrevia | null =>
      idea.notas ? { notas: idea.notas, documentos: idea.leidos.documentos, calculos: idea.calculos } : null;

    /**
     * Una propuesta del ideador. Solo la primera puede traer preguntas en vez
     * del perfil. Con `previo` sigue desde esa lectura en vez de recorrer otra
     * vez el expediente.
     */
    const idear = (id: string, numero: number, observaciones: string | null, previo: LecturaPrevia | null) =>
      step.run(id, async (): Promise<Idea> => {
        await avanzar({ estado: "ideando", rondas: numero });
        const { proyecto, documentos, indicaciones, anterior, respuestas, yaPregunto } = await insumos();
        const canal = canalCorridaIdea(ideacionId);
        // Verlo en vivo es un extra: si el canal falla, la ideación sigue.
        const enVivo = async (publicacion: Promise<unknown>) => {
          await publicacion.catch((err: unknown) => console.warn("idear-proyecto: no se pudo publicar en vivo:", err));
        };
        const pararAvance = vigilarAvance((avance) => enVivo(inngest.realtime.publish(canal.avance, { ronda: numero, ...avance })));
        try {
          const resultado = await idearPerfil({
            proyecto,
            documentos,
            investigacion,
            indicaciones,
            anterior,
            alcance,
            observaciones,
            respuestas,
            // Un ajuste no pregunta: el equipo ya dijo qué cambiar.
            puedePreguntar: numero === 1 && !yaPregunto && !anterior,
            ronda: numero,
            previo,
            eleccion,
            alEscribir: (borrador) => enVivo(inngest.realtime.publish(canal.borrador, { ronda: numero, borrador })),
          });
          await anotar(
            { tipo: "lectura", ronda: numero, ...resultado.leidos, omitidos: resultado.omitidos },
            resultado.perfil
              ? { tipo: "propuesta", ronda: numero, nombre: resultado.perfil.nombre }
              : { tipo: "preguntas", cantidad: resultado.preguntas.length },
          );
          // Los nulos escritos como texto ("null", "$0") quedan como null de verdad.
          return { ...resultado, perfil: resultado.perfil && normalizarPerfil(resultado.perfil) };
        } catch (err) {
          if (err instanceof ExpedienteDemasiadoGrandeError || err instanceof IdeaCortadaError) {
            throw new NonRetriableError(err.message);
          }
          throw err;
        } finally {
          pararAvance();
          await flushTelemetria();
        }
      });

    let idea: Idea = await idear("idear-1", 1, null, null);

    // Hugo tiene dudas que cambian el perfil: la función se pausa (sin consumir
    // cómputo) hasta que el equipo responda. La Server Action guarda las
    // respuestas y manda el evento.
    if (idea.preguntas.length > 0) {
      usos.push(idea.usage);
      const preguntas = idea.preguntas;
      await step.run("guardar-preguntas", async () => {
        if (!(await guardarPreguntasIdea({ ideacionId, preguntas }))) {
          throw new NonRetriableError(`La ideación ${ideacionId} ya no está en proceso`);
        }
      });
      const respondida = await step.waitForEvent("esperar-respuestas", {
        event: ideacionRespondida,
        timeout: ESPERA_RESPUESTAS,
        match: "data.ideacionId",
      });
      if (!respondida) {
        await step.run("vencer-preguntas", () =>
          marcarIdeacionFallida({
            ideacionId,
            error: "Nadie respondió las preguntas de Hugo en 7 días. Vuelve a idear cuando tengas las respuestas.",
          }),
        );
        return { ideacionId, rondas: 0, pasa: false };
      }
      if (respondida.data.modelo || respondida.data.esfuerzo) {
        eleccion = { modelo: respondida.data.modelo, esfuerzo: respondida.data.esfuerzo };
      }
      // Las respuestas no cambian lo que ya se leyó: sigue desde esas notas.
      idea = await idear("idear-1-con-respuestas", 1, null, lecturaDe(idea));
    }

    let validacion: ValidacionIdea | null = null;
    let ronda = 1;
    // Lo que dijo el validador en la ronda anterior y sobre qué ficha.
    let ultimaRevisada: DictamenAnterior | null = null;
    // La versión que ya pasó, mientras el ideador corrige sus observaciones medias.
    let aprobable: { idea: Idea; validacion: ValidacionIdea } | null = null;

    for (;;) {
      try {
        const numero = ronda;
        if (!idea.perfil) throw new Error("El ideador volvió a preguntar en vez de proponer el perfil");

        // Un campo mal llenado (un problema que dice «central», una cita sin
        // fuente) se reescribe con una llamada corta, sin gastar una ronda.
        // También uno que cuenta un alcance anterior: el modelo MGA lo copiaría.
        const fallas = [...fallasDeForma(idea.perfil), ...fallasDeAlcance(idea.perfil, alcance)];
        if (fallas.length > 0) {
          const conFallas = idea;
          const reparada = await step.run(`reparar-forma-${numero}`, async () => {
            const { proyecto } = await insumos();
            try {
              const resultado = await repararForma({ proyecto, perfil: conFallas.perfil!, fallas, notas: conFallas.notas, eleccion });
              return { ...resultado, perfil: normalizarPerfil(resultado.perfil) };
            } catch (err) {
              // Si la reparación falla, la revisión de forma y la del alcance devuelven el perfil al ideador.
              console.warn("idear-proyecto: no se pudo reparar la forma del perfil:", err);
              return null;
            } finally {
              await flushTelemetria();
            }
          });
          if (reparada) {
            usos.push(reparada.usage);
            idea = { ...idea, perfil: reparada.perfil };
          }
        }

        // Una cifra citada a un documento que no la trae, cuando otro de las
        // fuentes sí la trae, se corrige por código antes de que la vea el validador.
        const conCitas = idea;
        const citas = await step.run(`corregir-citas-${numero}`, async () => {
          const { documentos } = await insumos();
          return corregirCitasConExpediente(conCitas.perfil!, documentos, alcance);
        });
        idea = { ...idea, perfil: citas.perfil };
        const propuesta = idea;

        const revisada = ultimaRevisada;
        const revision: Revision = await step.run(`validar-${numero}`, async (): Promise<Revision> => {
          await avanzar({ estado: "validando" });
          // Un campo sin contenido real (el nombre del campo, "null") vuelve al
          // ideador sin gastar el validador: el código lo detecta solo.
          const forma = revisarForma(propuesta.perfil!);
          if (forma.length > 0) {
            // El detalle queda en la traza: sin él no se sabe qué campo falló.
            const detalle = forma.map((o) => o.detalle).join(" ");
            const validacion = dictamen({ resumen: `La propuesta tiene campos sin contenido real. ${detalle}`, observaciones: forma });
            await anotar({ tipo: "validacion", ronda: numero, pasa: false, resumen: validacion.resumen, altas: forma.length, observaciones: forma.length });
            return { validacion, usage: { entrada: 0, salida: 0, cacheLectura: 0, cacheEscritura: 0 } };
          }
          const { proyecto, respuestas, documentos, calculosAnteriores } = await insumos();
          try {
            const resultado = await validarPerfil({
              proyecto,
              perfil: propuesta.perfil!,
              investigacion,
              documentos: propuesta.leidos.documentos,
              expediente: documentos,
              respuestas,
              ronda: numero,
              calculos: sumarCalculos(calculosAnteriores, propuesta.calculos ?? []),
              anterior: revisada,
              alcance,
            });
            const { pasa, resumen, observaciones } = resultado.validacion;
            await anotar({
              tipo: "validacion",
              ronda: numero,
              pasa,
              resumen,
              altas: observaciones.filter((o) => o.severidad === "alta").length,
              observaciones: observaciones.length,
            });
            return resultado;
          } catch (err) {
            if (err instanceof ValidacionCortadaError) throw new NonRetriableError(err.message);
            throw err;
          } finally {
            await flushTelemetria();
          }
        });

        validacion = revision.validacion;
        // Un dictamen de forma lo puso el código sin llamar al validador: no hay nada que seguir.
        if (revisarForma(propuesta.perfil!).length === 0) ultimaRevisada = { validacion, perfil: propuesta.perfil };
        usos.push(propuesta.usage, revision.usage);
        if (ronda >= MAX_RONDAS || !convieneCorregir(validacion)) break;
        if (validacion.pasa) aprobable = { idea, validacion };

        ronda++;
        idea = await idear(`idear-${ronda}`, ronda, textoObservaciones(validacion), lecturaDe(propuesta));
      } catch (err) {
        // Corregir una idea que ya pasaba es una mejora: si falla, se entrega la que pasó.
        if (!aprobable) throw err;
        console.warn("idear-proyecto: no se pudo corregir la idea, queda la versión que pasó:", err);
        ({ idea, validacion } = aprobable);
        break;
      }
    }
    // Si la corrección dejó algo grave, vale más la versión que pasaba.
    if (aprobable && !validacion?.pasa) ({ idea, validacion } = aprobable);

    const perfil: PerfilIdea | null = idea.perfil;
    const { modelo, omitidos, calculos = [] } = idea;

    if (!perfil || !validacion) throw new Error("La ideación terminó sin perfil");
    const suma = (campo: keyof Uso) => usos.reduce((total, u) => total + u[campo], 0);

    await step.run("guardar-idea", async () => {
      const { calculosAnteriores } = await insumos();
      const guardada = await guardarIdea({
        ideacionId,
        perfil: perfil!,
        validacion: validacion!,
        calculos: sumarCalculos(calculosAnteriores, calculos),
        rondas: ronda,
        modelo,
        omitidos,
        consumo: {
          entrada: suma("entrada"),
          salida: suma("salida"),
          cacheLectura: suma("cacheLectura"),
          cacheEscritura: suma("cacheEscritura"),
          busquedasWeb: investigacion?.busquedas ?? 0,
        },
      });
      if (!guardada) throw new NonRetriableError(`La ideación ${ideacionId} ya no está en proceso`);
    });

    return { ideacionId, rondas: ronda, pasa: validacion.pasa };
  },
);
