/**
 * Busca productos del catálogo del DNP por palabras. El catálogo nombra lo que
 * se entrega con sus propias palabras ("Banco de maquinaria dotado"), no con
 * las del proyecto ("compra de una motoniveladora"): por eso también cuentan la
 * descripción, el programa y los indicadores, y no hace falta que estén todas
 * las palabras.
 */

export type ProductoBuscable = {
  codigo: string;
  nombre: string;
  descripcion: string;
  programa: string;
  medidoA: string;
  sector: string;
  /** Si lo puede usar una entidad territorial. Los demás son de entidades nacionales. */
  territorial: boolean;
  indicadores: { codigo: string; nombre: string; principal: boolean }[];
};

/** Lo que vale una palabra según dónde aparece. El nombre manda. */
const PESO = { nombre: 4, indicadores: 2, programa: 1.5, descripcion: 1 } as const;
type Campo = keyof typeof PESO;
const CAMPOS = Object.keys(PESO) as Campo[];

/** Lo que vale un producto que solo usan entidades nacionales: los proyectos los recibe una entidad territorial. */
const PESO_NACIONAL = 0.5;

const VACIAS = new Set("las los del que por para desde con sin una unos unas sobre como mas entre sus esta este nuevo nueva nuevos nuevas".split(" "));

/** Desde qué largo se compara solo el comienzo: así "maquinarias" y "maquinaria", o "dotación" y "dotado", son la misma palabra. */
const RAIZ = 6;

function raices(texto: string): string[] {
  const palabras = texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  return palabras.filter((p) => !VACIAS.has(p)).map((p) => {
    const singular = p.length > 4 ? p.replace(/(?<=[^aeiou])es$|s$/, "") : p;
    // Los participios y los sustantivos del catálogo comparten el comienzo: dot-ado y dot-ación, constru-ida y constru-cción.
    const base = singular.replace(/(?:acion|icion|cion|ado|ada|ido|ida)$/, "");
    return (base.length >= 3 ? base : singular).slice(0, RAIZ);
  });
}

/**
 * Los productos que mejor corresponden a la consulta, del más al menos
 * parecido. Una consulta de solo dígitos busca por el comienzo del código.
 */
export function buscarProductos<P extends ProductoBuscable>(productos: readonly P[], consulta: string, maximo: number): P[] {
  const buscado = consulta.trim();
  if (buscado.length < 2) return [];
  if (/^\d+$/.test(buscado)) return productos.filter((p) => p.codigo.startsWith(buscado)).slice(0, maximo);

  const pedidas = [...new Set(raices(buscado))];
  if (pedidas.length === 0) return [];
  const fichas = productos.map((producto) => {
    const textos: Record<Campo, string> = {
      nombre: producto.nombre,
      indicadores: producto.indicadores.map((i) => i.nombre).join(" "),
      programa: producto.programa,
      descripcion: producto.descripcion,
    };
    return { producto, campos: CAMPOS.map((c) => ({ peso: PESO[c], raices: new Set(raices(textos[c])) })), largo: raices(producto.nombre).length };
  });
  // Una palabra que está en medio catálogo ("servicio") no distingue: vale según lo rara que es.
  const rareza = new Map(
    pedidas.map((r) => {
      const con = fichas.filter((f) => f.campos.some((c) => c.raices.has(r))).length;
      return [r, con === 0 ? 0 : Math.log(1 + productos.length / con)] as const;
    }),
  );
  return fichas
    .map(({ producto, campos, largo }) => {
      const puntos = pedidas.reduce((suma, r) => suma + rareza.get(r)! * Math.max(0, ...campos.map((c) => (c.raices.has(r) ? c.peso : 0))), 0);
      // Entre dos con las mismas palabras, primero el de nombre más corto: es el más general.
      return { producto, puntos: (puntos * (producto.territorial ? 1 : PESO_NACIONAL)) / (1 + largo * 0.03) };
    })
    .filter((f) => f.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos || a.producto.codigo.localeCompare(b.producto.codigo))
    .slice(0, maximo)
    .map((f) => f.producto);
}
