import "server-only";
import type { VistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { listarParametrosEvaluacion } from "../data/listar-parametros-evaluacion";
import { analizarProyecto } from "../domain/analisis";

/** La evaluación económica y la programación del proyecto con los datos de la vista del modelo. Null sin modelo. */
export async function obtenerAnalisisEconomico(vista: VistaModelo) {
  if (!vista.fila) return null;
  const disponibles = await listarParametrosEvaluacion();
  return analizarProyecto({ modelo: vista.fila.modelo, presupuesto: vista.presupuesto, cronograma: vista.cronograma, disponibles });
}
