import type { Presupuesto } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { costosDeCadena } from "@/features/presupuesto/domain/costos-cadena";

/** Versión del archivo. La lee `extension/archivo.js`, que no acepta otra: las dos suben juntas. */
export const FORMATO_CARGUE = 1;

/**
 * Lo que recibe la extensión que llena la MGA Web (`extension/`). Un capítulo
 * en null no se puede llenar todavía y `faltan` dice por qué.
 */
export type CargueMga = {
  formato: typeof FORMATO_CARGUE;
  proyecto: { id: string; nombre: string; version: string };
  /** Siempre null mientras el presupuesto no cueste cada actividad por insumo (fase 3 del plan). */
  capitulos: { cadenaDeValor: null };
  /** Una frase por cada cosa, para mostrarla tal cual. */
  faltan: string[];
};

export type InsumosCargue = {
  proyecto: { id: string; nombre: string };
  modelo: { modelo: ModeloMga; version: number } | null;
  presupuesto: { presupuesto: Presupuesto | null; version: number } | null;
};

const frase = (texto: string) => `${texto.charAt(0).toUpperCase()}${texto.slice(1)}.`;

function faltaEnCadena({ modelo, presupuesto }: InsumosCargue): string[] {
  if (!modelo) return ["Hugo todavía no ha armado el modelo MGA de este proyecto."];
  const { productos } = modelo.modelo.preparacion;
  if (productos.length === 0) return ["El modelo MGA no tiene productos en la cadena de valor."];

  const faltan = productos.filter((p) => p.actividades.length === 0).map((p) => `El producto «${p.nombre}» no tiene actividades.`);
  if (!presupuesto?.presupuesto) {
    faltan.push("El proyecto no tiene presupuesto.");
  } else {
    const costos = costosDeCadena(modelo.modelo, presupuesto.presupuesto);
    if (costos.total === null) faltan.push("Al presupuesto le faltan cifras.");
    faltan.push(...costos.sinUbicar.map(frase));
  }
  // El presupuesto cuesta productos, no actividades. Repartirlo aquí sería inventar cifras.
  faltan.push("Hugo todavía no calcula el costo de cada actividad por insumo.");
  return faltan;
}

export function armarCargue(insumos: InsumosCargue): CargueMga {
  const { proyecto, modelo, presupuesto } = insumos;
  const versiones = [modelo && `modelo ${modelo.version}`, presupuesto?.presupuesto && `presupuesto ${presupuesto.version}`].filter(Boolean);
  return {
    formato: FORMATO_CARGUE,
    proyecto: { id: proyecto.id, nombre: proyecto.nombre, version: versiones.join(", ") || "sin modelo ni presupuesto" },
    capitulos: { cadenaDeValor: null },
    faltan: faltaEnCadena(insumos),
  };
}
