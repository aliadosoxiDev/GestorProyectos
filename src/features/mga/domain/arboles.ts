import type { ArbolDocumento } from "@/db/schema/formulaciones";
import type { ModeloMga, NodoArbolMga } from "@/db/schema/modelos-mga";

/**
 * Los árboles de problemas y de objetivos listos para dibujar: cada nodo con
 * su número, que es como se nombran entre sí ("atiende la causa 2"), y con las
 * relaciones entre causas y objetivos ya resueltas en los dos sentidos.
 */

/** `id` null: el nodo viene del documento técnico, no del modelo, y aquí no se edita. */
export type NodoDibujo = { id: string | null; numero: string; texto: string };
export type RamaDibujo = NodoDibujo & { hijos: NodoDibujo[] };
export type CausaDibujo = RamaDibujo & { id: string; objetivos: NodoDibujo[] };
export type ObjetivoDibujo = RamaDibujo & { id: string; causas: NodoDibujo[] };

export type ArbolesMga = {
  problemas: { centro: string; efectos: RamaDibujo[]; causas: CausaDibujo[] };
  objetivos: {
    centro: string;
    /** Del documento técnico. Vacío si no hay documento o no los trae. */
    fines: RamaDibujo[];
    medios: ObjetivoDibujo[];
    /** El documento trae medios indirectos, pero para otra cantidad de objetivos: no se sabe de cuál cuelga cada uno. */
    indirectosSinUbicar: boolean;
  };
};

function ramasDeNodos(nodos: readonly NodoArbolMga[]) {
  return nodos
    .filter((n) => n.padreId === null)
    .map((d, i) => ({
      id: d.id,
      numero: `${i + 1}`,
      texto: d.texto,
      hijos: nodos.filter((n) => n.padreId === d.id).map((h, j) => ({ id: h.id, numero: `${i + 1}.${j + 1}`, texto: h.texto })),
    }));
}

const hijosDeTexto = (textos: readonly string[], i: number): NodoDibujo[] => textos.map((texto, j) => ({ id: null, numero: `${i + 1}.${j + 1}`, texto }));

/**
 * Los medios indirectos del documento técnico que le tocan a cada objetivo del
 * modelo. Se atan por posición, y solo si hay tantos medios como objetivos.
 */
export function indirectosPorObjetivo(objetivos: number, documento: ArbolDocumento | null): string[][] {
  const mismos = documento?.causas.length === objetivos;
  return Array.from({ length: objetivos }, (_, i) => (mismos ? documento.causas[i].hijos : []));
}

/** `documento` es el árbol de objetivos del documento técnico, de donde salen los fines y los medios indirectos. */
export function arbolesDelModelo({ identificacion: ident }: ModeloMga, documento: ArbolDocumento | null): ArbolesMga {
  const causas = ramasDeNodos(ident.causas);
  const indirectos = indirectosPorObjetivo(ident.objetivosEspecificos.length, documento);
  const porId = new Map<string, NodoDibujo>(causas.flatMap((c) => [c, ...c.hijos]).map(({ id, numero, texto }) => [id, { id, numero, texto }]));
  const medios = ident.objetivosEspecificos.map((o, i) => ({
    id: o.id,
    numero: `${i + 1}`,
    texto: o.texto,
    hijos: hijosDeTexto(indirectos[i], i),
    causas: o.causaIds.flatMap((id) => porId.get(id) ?? []),
  }));
  return {
    problemas: {
      centro: ident.problema.enunciado.trim(),
      efectos: ramasDeNodos(ident.efectos),
      causas: causas.map((c) => ({
        ...c,
        objetivos: medios.filter((m) => m.causas.some((x) => x.id === c.id)).map(({ id, numero, texto }) => ({ id, numero, texto })),
      })),
    },
    objetivos: {
      centro: ident.objetivoGeneral.trim(),
      fines: (documento?.efectos ?? []).map((f, i) => ({ id: null, numero: `${i + 1}`, texto: f.texto, hijos: hijosDeTexto(f.hijos, i) })),
      medios,
      indirectosSinUbicar: Boolean(documento?.causas.some((c) => c.hijos.length > 0)) && indirectos.every((h) => h.length === 0),
    },
  };
}

/**
 * Lo que le falta al modelo para que los dos árboles queden enteros, dicho
 * para el equipo. No cuenta los fines ni los niveles indirectos: los primeros
 * no son del modelo y los segundos los recomienda la coherencia.
 */
export function faltasDeArboles(modelo: ModeloMga): string[] {
  const { problemas, objetivos } = arbolesDelModelo(modelo, null);
  return [
    !problemas.centro && "el problema central",
    problemas.efectos.length === 0 && "los efectos",
    problemas.causas.length === 0 && "las causas",
    !objetivos.centro && "el objetivo general",
    objetivos.medios.length === 0
      ? "los objetivos específicos"
      : problemas.causas.filter((c) => c.objetivos.length === 0).map((c) => `un objetivo para la causa ${c.numero}`),
  ]
    .flat()
    .filter((f): f is string => Boolean(f));
}
