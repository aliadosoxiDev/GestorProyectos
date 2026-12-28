import "server-only";
import { listarFormatos } from "../data/listar-formatos";
import { obtenerInsumosFormatos } from "../data/obtener-insumos-formatos";
import { prepararFormatos } from "../data/preparar-formatos";
import { planFormatos } from "./plan-formatos";

/**
 * Deja en cola los formatos que le tocan al proyecto en la etapa en que va.
 * Con `soloFaltantes` (al avanzar de etapa) no vuelve a llenar los que ya
 * están listos, para no reemplazar lo que el equipo trabajó. Uno que ya estaba
 * en cola sigue en ella aunque entretanto llegue al expediente: sacarlo aquí lo
 * dejaría pendiente para siempre. Devuelve los que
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
  const filas = await listarFormatos(proyectoId);
  const listos = new Set(soloFaltantes ? filas.filter((f) => f.estado === "listo").map((f) => f.formato) : []);
  const enCola = new Set(filas.filter((f) => f.estado === "pendiente").map((f) => f.formato));
  const tocan = new Set(formatos.map((f) => f.id));
  const ids = aplicables.filter((id) => enCola.has(id) || (tocan.has(id) && !listos.has(id)));
  await prepararFormatos({ proyectoId, ideacionId, formatos: ids, aplicables });
  return ids;
}
