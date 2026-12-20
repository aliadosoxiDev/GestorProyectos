import { conceptosRpc, type ConceptoRpc } from "./clasificacion";
import type { Cronograma, Presupuesto } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { evaluarProyecto, type Parametros, type ResultadoEvaluacion } from "./flujo";
import { regionalizar, revisarFinanciacion, type Financiacion, type Regionalizacion } from "./programacion";

export type AnalisisEconomico = {
  conceptos: ConceptoRpc[];
  resultado: ResultadoEvaluacion;
  financiacion: Financiacion;
  regionalizacion: Regionalizacion | null;
  /** Los parámetros del DNP cargados, para elegirlos. Vacío mientras nadie los cargue. */
  disponibles: Parametros[];
};

/**
 * La evaluación económica, la financiación y la regionalización de un
 * proyecto, con los parámetros que eligió su modelo entre los cargados. Lo
 * usan el panel, Hugo y el control de radicación.
 */
export function analizarProyecto({
  modelo,
  presupuesto,
  cronograma,
  disponibles,
}: {
  modelo: ModeloMga;
  presupuesto: Presupuesto | null;
  cronograma: Cronograma | null;
  disponibles: readonly Parametros[];
}): AnalisisEconomico {
  const parametros = disponibles.find((p) => p.codigo === modelo.evaluacion.parametros) ?? null;
  return {
    conceptos: parametros?.catalogos ? conceptosRpc(modelo, presupuesto, parametros.catalogos) : [],
    resultado: evaluarProyecto({ modelo, presupuesto, cronograma, parametros }),
    financiacion: revisarFinanciacion(modelo, presupuesto),
    regionalizacion: regionalizar(modelo, presupuesto),
    disponibles: [...disponibles],
  };
}
