import type { ActivoAlcance } from "@/db/schema/alcances";
import type { Dato, IndicadorMga, MedidaAlcance, ModeloMga, ProductoMga } from "@/db/schema/modelos-mga";
import type { Presupuesto } from "@/db/schema/presupuestos";
import { claveEncabezado } from "@/lib/libros";

/**
 * Las metas de la MGA que salen del alcance que confirmó el equipo: cuántas
 * sedes se atienden y cuántas unidades se entregan. Las cuenta el código, y al
 * volver a armar el modelo se cuentan otra vez con el alcance de ese momento.
 */
export type AlcanceModelo = {
  activos: Pick<ActivoAlcance, "componentes">[];
  /** Id de quien confirmó el último cambio. Vacío si su cuenta ya no existe. */
  confirmo: string;
};

const mismo = (a: string, b: string) => claveEncabezado(a) === claveEncabezado(b);

/** Lo que mide, contado en el alcance. Null si no se puede dar por cierto: nadie lo recibe, falta una cantidad o está por confirmar. */
export function contarAlcance({ activos }: AlcanceModelo, { mide, componentes }: MedidaAlcance): number | null {
  if (componentes.length === 0) return mide === "sedes" && activos.length > 0 ? activos.length : null;
  const reciben = activos.map((a) => a.componentes.filter((c) => componentes.some((n) => mismo(n, c.nombre)))).filter((cs) => cs.length > 0);
  if (reciben.length === 0) return null;
  if (mide === "sedes") return reciben.length;
  const todos = reciben.flat();
  return todos.some((c) => c.cantidad === null || c.porConfirmar) ? null : todos.reduce((s, c) => s + c.cantidad!, 0);
}

/** Los conteos del alcance en un texto, para saber si cambiaron desde el último armado. Un concepto nuevo tras una visita no los cambia. */
export function huellaAlcance(alcance: AlcanceModelo | null | undefined): string | null {
  if (!alcance) return null;
  const totales = new Map<string, { sedes: number; unidades: number; dudas: number }>();
  for (const c of alcance.activos.flatMap((a) => a.componentes)) {
    const clave = claveEncabezado(c.nombre);
    const t = totales.get(clave) ?? { sedes: 0, unidades: 0, dudas: 0 };
    totales.set(clave, { sedes: t.sedes + 1, unidades: t.unidades + (c.cantidad ?? 0), dudas: t.dudas + (c.cantidad === null || c.porConfirmar ? 1 : 0) });
  }
  return [`sedes ${alcance.activos.length}`, ...[...totales].sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, t]) => `${n} ${t.sedes}/${t.unidades}/${t.dudas}`)].join(", ");
}

const CUENTA_SEDES = /^((numero|cantidad) de )?sedes\b/;

/** Los componentes del alcance que cuentan los ítems que costean un producto. */
function componentesDe(producto: ProductoMga, presupuesto: Presupuesto | null): string[] {
  const partidas = presupuesto?.componentes.find((c) => c.id === producto.componenteId)?.partidas ?? [];
  return [...new Set(partidas.flatMap((p) => p.componenteAlcance ?? []))];
}

/**
 * Qué cuenta en el alcance la meta de un indicador: lo que se dijo al fijarla
 * o, si su nombre dice que son sedes, las que reciben lo que costea su
 * producto. Null si no se sabe: ahí la meta no sale del alcance.
 */
export function medidaDelAlcance(indicador: IndicadorMga, producto: ProductoMga, modelo: ModeloMga, presupuesto: Presupuesto | null): MedidaAlcance | null {
  const { respaldo } = indicador.meta;
  if (respaldo.tipo === "confirmado" && respaldo.alcance) return respaldo.alcance;
  if (!CUENTA_SEDES.test(claveEncabezado(indicador.nombre))) return null;
  const componentes = componentesDe(producto, presupuesto);
  if (componentes.length > 0) return { mide: "sedes", componentes };
  // Sin presupuesto, solo si no hay otro producto que se reparta las sedes.
  return !producto.componenteId && modelo.preparacion.productos.length === 1 ? { mide: "sedes", componentes: [] } : null;
}

/** Pone en las metas que salen del alcance lo que dice hoy. Las que fijó una persona o traen cita no las toca. */
export function ponerMetasDelAlcance(modelo: ModeloMga, alcance: AlcanceModelo | null | undefined, presupuesto: Presupuesto | null, en: string): ModeloMga {
  if (!alcance) return modelo;
  const cambios = new Map<string, { antes: number | null; despues: number }>();
  const meta = (i: IndicadorMga, p: ProductoMga): Dato<number> => {
    const { respaldo, valor } = i.meta;
    const suya = respaldo.tipo === "confirmado" && respaldo.alcance;
    const medida = medidaDelAlcance(i, p, modelo, presupuesto);
    if (!medida || (respaldo.tipo !== "sin_respaldo" && !suya)) return i.meta;
    const cuenta = contarAlcance(alcance, medida);
    if (cuenta === null) return suya ? { ...i.meta, respaldo: { tipo: "sin_respaldo", nota: "Salía del alcance confirmado y hoy no se puede contar ahí." } } : i.meta;
    if (suya && cuenta === valor) return i.meta;
    cambios.set(i.id, { antes: valor, despues: cuenta });
    return { valor: cuenta, respaldo: { tipo: "confirmado", por: alcance.confirmo, cita: null, alcance: medida }, actualizadoPor: null, actualizadoEn: en };
  };
  const productos = modelo.preparacion.productos.map((p) => ({ ...p, indicadores: p.indicadores.map((i) => ({ ...i, meta: meta(i, p) })) }));
  const vigencias = Map.groupBy(modelo.programacion.metasPorVigencia, (m) => m.indicadorId);
  return {
    ...modelo,
    preparacion: { ...modelo.preparacion, productos },
    programacion: {
      ...modelo.programacion,
      // Con una sola vigencia, su meta es la del indicador. Con varias, cómo se reparte la nueva lo decide el equipo.
      metasPorVigencia: modelo.programacion.metasPorVigencia.map((m) => {
        const cambio = cambios.get(m.indicadorId);
        return cambio && vigencias.get(m.indicadorId)?.length === 1 && m.meta === cambio.antes ? { ...m, meta: cambio.despues } : m;
      }),
    },
  };
}

/** Lo que mide, en palabras: "sedes que reciben Computadores portátiles". */
export const medidaEnTexto = ({ mide, componentes }: MedidaAlcance): string =>
  mide === "unidades" ? `unidades de ${componentes.join(", ")}` : componentes.length > 0 ? `sedes que reciben ${componentes.join(", ")}` : "sedes o activos";
