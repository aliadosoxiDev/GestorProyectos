import "server-only";
import type { AccionMensajeFase } from "@/db/schema";
import { lanzarEvaluacion, motivoParaNoEvaluar } from "@/features/evaluaciones/server/lanzar-evaluacion";
import { redactarDocumento } from "@/features/formulacion/server/lanzar-formulacion";
import { lanzarArmado } from "@/features/presupuesto/server/lanzar-armado";

/**
 * Lanza la acción que Hugo dejó lista en el hilo, ya con su respuesta
 * guardada. Se revisa otra vez si se puede: mientras Hugo contestaba alguien
 * pudo lanzarla desde la página. Devuelve si se lanzó y, si no, por qué.
 */
export async function lanzarAccionFase({
  proyectoId,
  accion,
  autor,
}: {
  proyectoId: string;
  accion: AccionMensajeFase;
  /** Quien escribió el mensaje que Hugo contestó: queda como quien la pidió. */
  autor: string;
}): Promise<{ lanzada: true } | { lanzada: false; motivo: string }> {
  try {
    switch (accion.tipo) {
      case "evaluar": {
        const motivo = await motivoParaNoEvaluar(proyectoId);
        if (motivo) return { lanzada: false, motivo };
        await lanzarEvaluacion({ proyectoId, iniciadaPor: autor });
        break;
      }
      case "armar_presupuesto":
        await lanzarArmado(proyectoId);
        break;
      case "redactar":
        await redactarDocumento({ proyectoId, iniciadaPor: autor, indicaciones: accion.indicaciones });
        break;
    }
    return { lanzada: true };
  } catch (err) {
    return { lanzada: false, motivo: err instanceof Error ? err.message : "No se pudo lanzar." };
  }
}
