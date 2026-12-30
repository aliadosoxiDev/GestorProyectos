import { NonRetriableError } from "inngest";
import { expedienteConMetadatos } from "@/db/expediente";
import { obtenerAlcanceConfirmado } from "@/features/alcance/data/obtener-alcance-confirmado";
import { anotarTrazaIdea } from "@/features/ideacion/data/anotar-traza-idea";
import { guardarIdea } from "@/features/ideacion/data/guardar-idea";
import { marcarIdeacionFallida } from "@/features/ideacion/data/marcar-ideacion-fallida";
import { obtenerFicha } from "@/features/ideacion/data/obtener-ficha";
import { obtenerIdeacion } from "@/features/ideacion/data/obtener-ideacion";
import { ESCRITA_EN_CLAUDE } from "@/features/ideacion/domain/entrega";
import { ValidacionCortadaError, validarPerfil } from "@/features/ideacion/server/agente-validador";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { ideacionCancelada, ideacionEntregada } from "../events";

/**
 * El validador revisa una idea escrita en Claude y la deja esperando la
 * revisión del equipo. No la corrige Hugo: el dictamen se lee en Claude, y la
 * persona decide ahí qué cambiar y si la entrega otra vez.
 */
export const validarIdeaEntregadaFn = inngest.createFunction(
  {
    id: "validar-idea-entregada",
    triggers: [ideacionEntregada],
    cancelOn: [{ event: ideacionCancelada, match: "data.ideacionId" }],
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    onFailure: async ({ event, error }) => {
      const { ideacionId } = event.data.event.data as { ideacionId: string };
      await marcarIdeacionFallida({ ideacionId, error: `El validador no pudo revisar la idea escrita en Claude. Entrégala otra vez desde allá. ${error.message}` });
    },
  },
  async ({ event, step }) => {
    const { ideacionId, proyectoId } = event.data;
    const leer = async () => {
      const ideacion = await obtenerIdeacion(ideacionId);
      if (!ideacion?.perfil) throw new NonRetriableError(`La ideación ${ideacionId} no existe o no tiene perfil`);
      return { ...ideacion, perfil: ideacion.perfil };
    };

    const { validacion, usage } = await step.run("validar", async () => {
      const ideacion = await leer();
      const [proyecto, documentos, alcance, anterior] = await Promise.all([
        obtenerFicha(proyectoId),
        expedienteConMetadatos(proyectoId),
        obtenerAlcanceConfirmado(proyectoId),
        ideacion.basadaEn ? obtenerIdeacion(ideacion.basadaEn) : undefined,
      ]);
      if (!proyecto) throw new NonRetriableError(`El proyecto ${proyectoId} no existe`);
      try {
        const resultado = await validarPerfil({
          proyecto,
          perfil: ideacion.perfil,
          investigacion: ideacion.investigacion
            ? { informe: ideacion.investigacion, fuentes: ideacion.traza.flatMap((e) => (e.tipo === "investigacion" ? e.paginas : [])) }
            : null,
          documentos: documentos.map((d) => d.nombre),
          expediente: documentos,
          respuestas: ideacion.respuestas,
          ronda: 1,
          calculos: ideacion.calculos,
          anterior: anterior?.validacion ? { validacion: anterior.validacion, perfil: anterior.perfilValidado } : null,
          alcance,
        });
        const { pasa, resumen, observaciones } = resultado.validacion;
        await anotarTrazaIdea({
          ideacionId,
          eventos: [{ tipo: "validacion", en: new Date().toISOString(), ronda: 1, pasa, resumen, altas: observaciones.filter((o) => o.severidad === "alta").length, observaciones: observaciones.length }],
        });
        return resultado;
      } catch (err) {
        if (err instanceof ValidacionCortadaError) throw new NonRetriableError(err.message);
        throw err;
      } finally {
        await flushTelemetria();
      }
    });

    await step.run("guardar-idea", async () => {
      const { perfil, calculos } = await leer();
      const guardada = await guardarIdea({ ideacionId, perfil, validacion, calculos, rondas: 1, modelo: ESCRITA_EN_CLAUDE, omitidos: [], consumo: { ...usage, busquedasWeb: 0 } });
      if (!guardada) throw new NonRetriableError(`La ideación ${ideacionId} ya no está en proceso`);
    });
    return { ideacionId, pasa: validacion.pasa };
  },
);
