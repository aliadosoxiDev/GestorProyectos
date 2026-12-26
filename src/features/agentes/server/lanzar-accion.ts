import "server-only";
import type { AccionMensajeFase } from "@/db/schema";
import { lanzarPropuestaCertificados } from "@/features/certificados/server/lanzar-certificados";
import { lanzarEvaluacion, motivoParaNoEvaluar } from "@/features/evaluaciones/server/lanzar-evaluacion";
import { revisarEvaluacionDe } from "@/features/evaluaciones/server/revisar-evaluacion";
import { aprobarIdeaDe } from "@/features/formatos/server/aprobar-idea";
import type { EleccionModelo } from "@/features/conversaciones/schemas";
import { idearDesdeHilo } from "@/features/ideacion/server/lanzar-idea";
import { redactarDocumento } from "@/features/formulacion/server/lanzar-formulacion";
import { revisarDocumento } from "@/features/formulacion/server/revisar-formulacion";
import { lanzarArmado } from "@/features/presupuesto/server/lanzar-armado";
import { declararListo } from "@/features/radicacion/server/declarar-listo";

type Resultado = { lanzada: true } | { lanzada: false; motivo: string };

const resultado = (motivo: string | null): Resultado => (motivo ? { lanzada: false, motivo } : { lanzada: true });

/**
 * Lanza la acción que Hugo dejó en el hilo: al guardar su respuesta, o cuando
 * una persona confirma su propuesta. Se revisa otra vez si se puede: mientras
 * tanto alguien pudo lanzarla o decidir desde la página. Devuelve si se lanzó
 * y, si no, por qué.
 */
export async function lanzarAccionFase({
  proyectoId,
  hiloId,
  accion,
  autor,
  eleccion,
}: {
  proyectoId: string;
  /** El hilo de la propuesta: ahí se ve la ideación que lance. */
  hiloId: string;
  accion: AccionMensajeFase;
  /** Quien la pidió o confirmó: queda como responsable. */
  autor: string;
  /** El modelo y el esfuerzo que tenía elegidos quien confirmó. Hoy solo los usa la ideación. */
  eleccion?: EleccionModelo;
}): Promise<Resultado> {
  try {
    switch (accion.tipo) {
      case "idear":
        await idearDesdeHilo({ proyectoId, autor, indicaciones: accion.indicaciones, sobreId: accion.sobre?.id ?? null, hiloId, eleccion });
        return { lanzada: true };
      case "aprobar_idea":
        if (!accion.sobre) return { lanzada: false, motivo: "La propuesta no dice qué idea aprobar." };
        return resultado(await aprobarIdeaDe({ ideacionId: accion.sobre.id, proyectoId, comentario: accion.indicaciones, revisorId: autor }));
      case "evaluar": {
        const motivo = await motivoParaNoEvaluar(proyectoId);
        if (motivo) return { lanzada: false, motivo };
        await lanzarEvaluacion({ proyectoId, iniciadaPor: autor });
        return { lanzada: true };
      }
      case "armar_presupuesto":
        await lanzarArmado(proyectoId);
        return { lanzada: true };
      case "preparar_certificados":
        await lanzarPropuestaCertificados({ proyectoId, indicaciones: accion.indicaciones, rehacer: accion.forzar ?? false });
        return { lanzada: true };
      case "redactar":
        await redactarDocumento({ proyectoId, iniciadaPor: autor, indicaciones: accion.indicaciones });
        return { lanzada: true };
      case "aprobar_evaluacion":
        if (!accion.sobre) return { lanzada: false, motivo: "La propuesta no dice qué evaluación aprobar." };
        return resultado(
          await revisarEvaluacionDe({ evaluacionId: accion.sobre.id, proyectoId, aprobada: true, comentario: accion.indicaciones, revisorId: autor }),
        );
      case "aprobar_documento":
        if (accion.sobre?.edicion === undefined) return { lanzada: false, motivo: "La propuesta no dice qué edición del documento aprobar." };
        return resultado(
          await revisarDocumento({
            formulacionId: accion.sobre.id,
            proyectoId,
            aprobada: true,
            edicionRevisada: accion.sobre.edicion,
            comentario: accion.indicaciones,
            revisorId: autor,
          }),
        );
      case "declarar_listo":
        return resultado(await declararListo(proyectoId, autor));
    }
  } catch (err) {
    return { lanzada: false, motivo: err instanceof Error ? err.message : "No se pudo lanzar." };
  }
}
