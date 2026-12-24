import "server-only";
import { listarFormatos } from "../data/listar-formatos";
import { obtenerInsumosFormatos } from "../data/obtener-insumos-formatos";
import { prepararFormatos } from "../data/preparar-formatos";
import { planFormatos } from "./plan-formatos";

/**
 * Deja en cola los formatos que le tocan al proyecto en la etapa en que va.
 * Con `soloFaltantes` (al avanzar de etapa) no vuelve a llenar los que ya
 * están listos, para no reemplazar lo que el equipo trabajó. Devuelve los que
 * quedaron en cola, o null si la idea no está aprobada o el proyecto no existe.
 */
export async function prepararFormatosIdea({
  proyectoId,
  ideacionId,
  soloFaltantes = false,
}: {
  proyectoId: string;
  ideacionId: string;
  soloFaltantes?: boolean;
}): Promise<string[] | null> {
  const insumos = await obtenerInsumosFormatos({ proyectoId, ideacionId });
  if (!insumos) return null;
  const { formatos, aplicables } = await planFormatos(insumos.proyecto, insumos.perfil);
  const listos = new Set(soloFaltantes ? (await listarFormatos(proyectoId)).filter((f) => f.estado === "listo").map((f) => f.formato) : []);
  const ids = formatos.map((f) => f.id).filter((id) => !listos.has(id));
  await prepararFormatos({ proyectoId, ideacionId, formatos: ids, aplicables });
  return ids;
}
