import type { Cronograma, Presupuesto } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import type { CatalogosRpc } from "@/db/schema/parametros-evaluacion";
import { costearPorInsumo, type ActividadCosteada } from "@/features/evaluacion-economica/domain/costo-insumos";
import { armarNuevoProyecto, type FichaCargue, type NuevoProyectoCargue } from "./nuevo-proyecto";

/** Versión del archivo. La lee `extension/archivo.js`, que no acepta otra: las dos suben juntas. */
export const FORMATO_CARGUE = 1;

/**
 * Lo que recibe la extensión que llena la MGA Web (`extension/`). Un capítulo
 * en null no se puede llenar todavía y `faltan` dice por qué. Crear el proyecto
 * no depende de lo demás y lleva su propia lista.
 */
export type CargueMga = {
  formato: typeof FORMATO_CARGUE;
  proyecto: { id: string; nombre: string; version: string };
  capitulos: { nuevoProyecto: NuevoProyectoCargue; cadenaDeValor: { productos: ProductoCargue[] } | null };
  /** Una frase por cada cosa, para mostrarla tal cual. */
  faltan: string[];
};

/** `numero` es el de la MGA: el objetivo específico y el puesto del producto en él, "1.2". */
export type ProductoCargue = { numero: string; nombre: string; actividades: ActividadCosteada[] };

export type InsumosCargue = {
  proyecto: FichaCargue & { id: string };
  modelo: { modelo: ModeloMga; version: number } | null;
  presupuesto: { presupuesto: Presupuesto | null; cronograma: Cronograma | null; version: number } | null;
};

/** Los que el DNP pide no escribir en los campos de texto, porque causan errores. */
const SIMBOLOS = /["'“”‘’°′″]/;

function cadenaDeValor({ modelo, presupuesto }: InsumosCargue, catalogos: CatalogosRpc | null): { productos: ProductoCargue[] | null; faltan: string[] } {
  if (!modelo) return { productos: null, faltan: ["Hugo todavía no ha armado el modelo MGA de este proyecto."] };
  const { preparacion, identificacion } = modelo.modelo;
  if (preparacion.productos.length === 0) return { productos: null, faltan: ["El modelo MGA no tiene productos en la cadena de valor."] };
  if (!presupuesto?.presupuesto) return { productos: null, faltan: ["El proyecto no tiene presupuesto."] };

  const costeo = costearPorInsumo({ modelo: modelo.modelo, presupuesto: presupuesto.presupuesto, cronograma: presupuesto.cronograma, catalogos });
  const faltan = [...costeo.faltan];
  const productos: ProductoCargue[] = [];
  for (const p of preparacion.productos) {
    const objetivo = identificacion.objetivosEspecificos.findIndex((o) => o.id === p.objetivoId);
    if (objetivo < 0) faltan.push(`El producto «${p.nombre}» no tiene objetivo específico.`);
    const puesto = preparacion.productos.filter((q) => q.objetivoId === p.objetivoId).indexOf(p);
    const nombres = new Set<string>();
    for (const { nombre } of p.actividades) {
      if (SIMBOLOS.test(nombre)) faltan.push(`La actividad «${nombre}» lleva comillas o símbolos de grados, y la MGA no los recibe bien. Cámbiale el nombre.`);
      if (nombres.has(nombre.trim().toLowerCase())) faltan.push(`En «${p.nombre}» hay dos actividades llamadas «${nombre}».`);
      nombres.add(nombre.trim().toLowerCase());
    }
    productos.push({ numero: `${objetivo + 1}.${puesto + 1}`, nombre: p.nombre, actividades: costeo.productos?.find((c) => c.id === p.id)?.actividades ?? [] });
  }
  return { productos: faltan.length > 0 ? null : productos, faltan };
}

/** `parametros`: los del DNP que están cargados. De los que eligió el modelo salen los nombres de los insumos. */
export function armarCargue(insumos: InsumosCargue, parametros: readonly { codigo: string; catalogos?: CatalogosRpc | null }[]): CargueMga {
  const { proyecto, modelo, presupuesto } = insumos;
  const versiones = [modelo && `modelo ${modelo.version}`, presupuesto?.presupuesto && `presupuesto ${presupuesto.version}`].filter(Boolean);
  const catalogos = parametros.find((p) => p.codigo === modelo?.modelo.evaluacion.parametros)?.catalogos ?? null;
  const { productos, faltan } = cadenaDeValor(insumos, catalogos);
  return {
    formato: FORMATO_CARGUE,
    proyecto: { id: proyecto.id, nombre: proyecto.nombre, version: versiones.join(", ") || "sin modelo ni presupuesto" },
    capitulos: { nuevoProyecto: armarNuevoProyecto(proyecto, modelo?.modelo ?? null), cadenaDeValor: productos && { productos } },
    faltan,
  };
}
