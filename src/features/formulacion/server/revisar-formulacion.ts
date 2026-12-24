import "server-only";
import { fotografiarModeloMga } from "@/features/mga/server/armar-modelo-mga";
import { inngest } from "@/inngest/client";
import { formatosSolicitados } from "@/inngest/events";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { obtenerFormulacion } from "../data/obtener-formulacion";
import { registrarRevisionFormulacion } from "../data/registrar-revision-formulacion";
import { dictamenFavorable, dictamenVigente } from "../domain/estados";
import { lanzarFormulacion } from "./lanzar-formulacion";

type Formulacion = NonNullable<Awaited<ReturnType<typeof obtenerFormulacion>>>;

/** Por qué no se puede aprobar el documento, o null si se puede. */
export function motivoParaNoAprobarDocumento(formulacion: Formulacion): string | null {
  if (formulacion.estado !== "esperando_revision") return "El documento no está esperando revisión.";
  if (!dictamenVigente(formulacion) || formulacion.pdfDeEdicion !== formulacion.edicionesDocumento) {
    return "Revisa el dictamen y el PDF de la última edición antes de aprobar.";
  }
  if (!dictamenFavorable(formulacion)) return "El validador no dio el documento por bueno. Pide a Hugo los ajustes antes de aprobarlo.";
  return null;
}

/** Lo que se decide sobre el documento: aprobar una edición del PDF o pedir ajustes con un comentario. */
export type DecisionDocumento = { aprobada: true; edicionRevisada: number; comentario: string | null } | { aprobada: false; comentario: string };

/**
 * Registra la decisión de una persona sobre el documento técnico: desde el
 * botón del panel o confirmando la propuesta de Hugo en el hilo. Aprobarlo
 * exige el dictamen favorable de la edición vigente, no mueve el proyecto y
 * deja una foto del modelo MGA con que se armó (los datos del PDF quedan en la formulación).
 * Pedir ajustes lo deja rechazado y lanza otra formulación que parte de él.
 * Devuelve el motivo si no se pudo.
 */
export async function revisarDocumento({
  formulacionId,
  proyectoId,
  revisorId,
  ...decision
}: DecisionDocumento & { formulacionId: string; proyectoId?: string; revisorId: string }): Promise<string | null> {
  const formulacion = await obtenerFormulacion(formulacionId, proyectoId);
  if (!formulacion) return "Formulación no encontrada.";
  if (decision.aprobada) {
    const motivo = motivoParaNoAprobarDocumento(formulacion);
    if (motivo) return motivo;
  }

  const registrada = await registrarRevisionFormulacion({
    formulacionId: formulacion.id,
    ...(decision.aprobada ? { aprobada: true, edicionRevisada: decision.edicionRevisada } : { aprobada: false }),
    comentario: decision.comentario || null,
    revisorId,
  });
  if (!registrada) return "El documento cambió o ya fue revisado. Revisa el PDF vigente antes de volver a decidir.";

  if (decision.aprobada) {
    await fotografiarModeloMga(formulacion.proyectoId, "aprobar_formulacion", revisorId, `Documento técnico aprobado en la edición ${decision.edicionRevisada}.`);
    // Con el documento aprobado Hugo llena la carta. Si el aviso no sale, se pide desde Formatos.
    await inngest
      .send(formatosSolicitados.create({ proyectoId: formulacion.proyectoId }))
      .catch((err: unknown) => console.error("revisarDocumento: no se pudo pedir el llenado de formatos:", err));
  }

  if (!decision.aprobada && (await obtenerEstadoProyecto(formulacion.proyectoId)) === "en_formulacion") {
    await lanzarFormulacion({ proyectoId: formulacion.proyectoId, iniciadaPor: revisorId, indicaciones: decision.comentario, basadaEn: formulacion.id });
  }
  return null;
}
