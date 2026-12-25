import "server-only";
import { obtenerIdeacion } from "@/features/ideacion/data/obtener-ideacion";
import { registrarRevisionIdea } from "@/features/ideacion/data/registrar-revision-idea";
import { armarModeloMgaSinBloquear } from "@/features/mga/server/armar-modelo-mga";
import { inngest } from "@/inngest/client";
import { formatosSolicitados } from "@/inngest/events";
import { prepararFormatosIdea } from "./preparar-formatos-idea";

/**
 * Aprueba la idea en revisión, deja en cola los formatos del expediente para
 * que aparezcan de inmediato, los manda a llenar y arma el modelo MGA. Vale
 * igual desde el botón y desde la propuesta de Hugo en el chat. Devuelve el
 * motivo si no se pudo, o null.
 */
export async function aprobarIdeaDe({
  ideacionId,
  proyectoId,
  comentario,
  revisorId,
}: {
  ideacionId: string;
  /** Si se sabe de qué proyecto tiene que ser la idea. */
  proyectoId?: string;
  comentario: string | null;
  revisorId: string;
}): Promise<string | null> {
  const ideacion = await obtenerIdeacion(ideacionId);
  if (!ideacion || (proyectoId && ideacion.proyectoId !== proyectoId)) return "Ideación no encontrada";

  const registrada = await registrarRevisionIdea({ ideacionId, aprobada: true, comentario, revisorId });
  if (!registrada) return "La idea ya no está esperando revisión";

  await prepararFormatosIdea({ proyectoId: ideacion.proyectoId, ideacionId });
  await inngest.send(formatosSolicitados.create({ proyectoId: ideacion.proyectoId, ideacionId }));
  await armarModeloMgaSinBloquear(ideacion.proyectoId);
  return null;
}
