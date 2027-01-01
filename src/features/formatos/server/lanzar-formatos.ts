import "server-only";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { inngest } from "@/inngest/client";
import { formatosSolicitados } from "@/inngest/events";
import { encolarFormato } from "../data/encolar-formato";
import { listarFormatos } from "../data/listar-formatos";
import { obtenerInsumosFormatos } from "../data/obtener-insumos-formatos";
import { FORMATOS, type IdFormato } from "../domain/catalogo";
import { formatosEnProceso } from "../domain/estados";
import { planFormatos } from "./plan-formatos";
import { prepararFormatosIdea } from "./preparar-formatos-idea";

export type ResultadoLanzarFormatos =
  | { ok: true; formatos: string[] }
  | { ok: false; error: string };

/**
 * Pide a Hugo que llene los formatos del expediente con la última idea aprobada,
 * o uno puntual si viene `formato`. Lo usan los botones de la app y `pedirAHugo`
 * por MCP con exactamente los mismos motivos de rechazo.
 */
export async function lanzarFormatosDe({
  proyectoId,
  formato,
  exigirPendientes = false,
}: {
  proyectoId: string;
  formato?: string;
  /** Solo el conector MCP exige que haya formatos pendientes; el botón de la app conserva su comportamiento original. */
  exigirPendientes?: boolean;
}): Promise<ResultadoLanzarFormatos> {
  const idea = await obtenerIdeaAprobada(proyectoId);
  if (!idea) return { ok: false, error: "Primero aprueba la idea del proyecto" };
  if (formatosEnProceso(await listarFormatos(proyectoId))) {
    return { ok: false, error: "Hugo ya está llenando los formatos de este proyecto" };
  }

  if (formato) {
    if (!(formato in FORMATOS)) return { ok: false, error: "Formato no válido" };
    const insumos = await obtenerInsumosFormatos({ proyectoId, ideacionId: idea.id });
    if (!insumos) return { ok: false, error: "Proyecto no encontrado" };
    const { aplicables } = await planFormatos(insumos.proyecto, insumos.perfil);
    if (!aplicables.includes(formato as IdFormato)) return { ok: false, error: "Ese formato no aplica al proyecto" };
    await encolarFormato({ proyectoId, formato, ideacionId: idea.id });
    await inngest.send(formatosSolicitados.create({ proyectoId, ideacionId: idea.id, formato }));
    return { ok: true, formatos: [formato] };
  }

  const ids = await prepararFormatosIdea({ proyectoId, ideacionId: idea.id });
  if (!ids) return { ok: false, error: "Proyecto no encontrado" };
  if (exigirPendientes && ids.length === 0) {
    return { ok: false, error: "No hay formatos pendientes para este proyecto en su etapa actual" };
  }
  await inngest.send(formatosSolicitados.create({ proyectoId, ideacionId: idea.id }));
  return { ok: true, formatos: ids };
}
