import { NonRetriableError } from "inngest";
import type { EventoIdea, PerfilIdea, ValidacionIdea } from "@/db/schema";
import { modeloElegido } from "@/features/conversaciones/server/modelo-elegido";
import { preferenciasProyecto } from "@/features/conversaciones/server/preferencias";
import { criteriosParaProyecto } from "@/features/criterios/server/contexto";
import { guardarAvance } from "@/features/ideacion/data/guardar-avance";
import { recuperarAvance } from "@/features/ideacion/data/recuperar-avance";
import { claveInvestigacion, claveLote } from "@/features/ideacion/server/avances";
import { anotarTrazaIdea } from "@/features/ideacion/data/anotar-traza-idea";
import { avanzarIdeacion } from "@/features/ideacion/data/avanzar-ideacion";
import { guardarPreguntasIdea } from "@/features/ideacion/data/guardar-preguntas-idea";
import { guardarIdea, type ConsumoIdeacion } from "@/features/ideacion/data/guardar-idea";
import { marcarIdeacionFallida } from "@/features/ideacion/data/marcar-ideacion-fallida";
import { obtenerInsumosIdeacion } from "@/features/ideacion/data/obtener-insumos-ideacion";
import { ValidacionCortadaError, validarPerfil } from "@/features/ideacion/server/agente-validador";
import { IdeaCortadaError } from "@/features/ideacion/server/agente-ideador";
import { CambioExpediente, leerLoteIdea, planearLectura, type LecturaIdea } from "@/features/ideacion/server/lotes";
import { sinCopias } from "@/features/ideacion/domain/lectura";
import { idearConDocumentos } from "@/features/ideacion/server/idear";
import { investigarTerritorio } from "@/features/ideacion/server/investigar";
import { normalizarPerfil, revisarForma } from "@/features/ideacion/domain/forma";
import { dictamen, MAX_RONDAS, textoObservaciones } from "@/features/ideacion/domain/validacion";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";
import { avanceWorker, type AvanceWorker } from "@/lib/ai/models";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { env } from "@/env";
import { canalCorridaIdea } from "@/features/ideacion/canal";
import { inngest } from "../client";
import { ideacionCancelada, ideacionRespondida, ideacionSolicitada } from "../events";

/** Cuánto espera Hugo las respuestas del equipo antes de dar la ideación por vencida. */
const ESPERA_RESPUESTAS = "7d";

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
type Idea = Awaited<ReturnType<typeof idearConDocumentos>>;
type Revision = Awaited<ReturnType<typeof validarPerfil>>;

/**
 * Agente de ideación con validador:
 *   investigación en internet (o la de la idea anterior, si es un ajuste) →
 *   ideador (que puede preguntar al equipo y
 *   esperar sus respuestas) → revisión de forma por código → validador → (si no pasa, el ideador corrige con
 *   sus observaciones, una vez) → revisión humana.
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
      return { ...datos, indicaciones: [preferencias, criterios, datos.indicaciones].filter(Boolean).join("\n\n") || null };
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

    const usos: Uso[] = investigacion ? [investigacion.usage] : [];

    // Los lotes se comparten entre las preguntas y las propuestas. Limitar la
    // concurrencia también acota las descargas de libros de gran tamaño.
    const plan = await step.run("planear-lectura", async () => {
      try {
        return await planearLectura(await insumos());
      } catch (err) {
        if (err instanceof ExpedienteDemasiadoGrandeError) throw new NonRetriableError(err.message);
        throw err;
      }
    });
    const lectura: LecturaIdea | undefined = plan ? { plan, hallazgos: [], filas: [] } : undefined;
    if (plan && lectura) {
      const simultaneos = 3;
      for (let i = 0; i < plan.lotes.length; i += simultaneos) {
        const resultados = await Promise.all(plan.lotes.slice(i, i + simultaneos).map((lote, j) =>
          step.run(`leer-lote-${i + j}`, async () => {
            try {
              const datos = await insumos();
              const modelo = await modeloElegido("ideador", eleccion, "low");
              const clave = claveLote(plan, lote, datos, modelo.id);
              const previo = reintentoDe ? await recuperarAvance(proyectoId, clave) : null;
              const resultado = previo?.posiciones
                ? { ...previo.posiciones, usage: null }
                : await leerLoteIdea(plan, lote, datos, { modelo: modelo.modelo, esfuerzo: modelo.esfuerzoMinimo });
              const { filas, hallazgos } = resultado;
              await guardarAvance(ideacionId, clave, { filas, hallazgos });
              return resultado;
            } catch (err) {
              if (err instanceof CambioExpediente) throw new NonRetriableError(err.message);
              throw err;
            } finally {
              await flushTelemetria();
            }
          }),
        ));
        for (const resultado of resultados) {
          lectura.filas.push(...resultado.filas);
          lectura.hallazgos.push(...resultado.hallazgos);
          if (resultado.usage) usos.push(resultado.usage);
        }
      }
    }

    /** Una propuesta del ideador. Solo la primera puede traer preguntas en vez del perfil. */
    const idear = (id: string, numero: number, observaciones: string | null) =>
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
          const resultado = await idearConDocumentos({
            proyecto,
            documentos,
            lectura,
            investigacion,
            indicaciones,
            anterior,
            observaciones,
            respuestas,
            // Un ajuste no pregunta: el equipo ya dijo qué cambiar.
            puedePreguntar: numero === 1 && !yaPregunto && !anterior,
            ronda: numero,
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
          if (err instanceof ExpedienteDemasiadoGrandeError || err instanceof IdeaCortadaError || err instanceof CambioExpediente) {
            throw new NonRetriableError(err.message);
          }
          throw err;
        } finally {
          pararAvance();
          await flushTelemetria();
        }
      });

    let idea: Idea = await idear("idear-1", 1, null);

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
      idea = await idear("idear-1-con-respuestas", 1, null);
    }

    let validacion: ValidacionIdea | null = null;
    let ronda = 1;

    for (;;) {
      const numero = ronda;
      const propuesta = idea;
      if (!propuesta.perfil) throw new Error("El ideador volvió a preguntar en vez de proponer el perfil");

      const revision: Revision = await step.run(`validar-${numero}`, async (): Promise<Revision> => {
        await avanzar({ estado: "validando" });
        // Un campo sin contenido real (el nombre del campo, "null") vuelve al
        // ideador sin gastar el validador: el código lo detecta solo.
        const forma = revisarForma(propuesta.perfil!);
        if (forma.length > 0) {
          const validacion = dictamen({ resumen: "La propuesta tiene campos sin contenido real.", observaciones: forma });
          await anotar({ tipo: "validacion", ronda: numero, pasa: false, resumen: validacion.resumen, altas: forma.length, observaciones: forma.length });
          return { validacion, usage: { entrada: 0, salida: 0, cacheLectura: 0, cacheEscritura: 0 } };
        }
        const { proyecto, respuestas, documentos } = await insumos();
        try {
          const resultado = await validarPerfil({
            proyecto,
            perfil: propuesta.perfil!,
            investigacion,
            documentos: propuesta.leidos.documentos,
            expediente: documentos,
            respuestas,
            ronda: numero,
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
      usos.push(propuesta.usage, revision.usage);
      if (validacion.pasa || ronda >= MAX_RONDAS) break;

      ronda++;
      idea = await idear(`idear-${ronda}`, ronda, textoObservaciones(validacion));
    }

    const perfil: PerfilIdea | null = idea.perfil;
    const { modelo, omitidos } = idea;

    if (!perfil || !validacion) throw new Error("La ideación terminó sin perfil");
    const suma = (campo: keyof Uso) => usos.reduce((total, u) => total + u[campo], 0);

    await step.run("guardar-idea", async () => {
      const guardada = await guardarIdea({
        ideacionId,
        perfil: perfil!,
        validacion: validacion!,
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
