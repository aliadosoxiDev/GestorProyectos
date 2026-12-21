import "server-only";
import risaralda from "../../../../contenido/precios-unitarios/risaralda.json";
import { departamentoConsultable, municipioConsultable } from "@/lib/territorio";
import type { DocumentoWeb } from "./lectura-web";

/**
 * Análisis de precios unitarios (APU) de referencia que publican las
 * gobernaciones (`pnpm precios-unitarios:actualizar <departamento>`). Cada ítem
 * trae su valor por unidad, en costo directo sin AIU, y su análisis de
 * materiales, mano de obra y equipo.
 */

type Listado = typeof risaralda;
type Item = Listado["items"][number];

/** Listados cargados, por el nombre del departamento en la DIVIPOLA. */
export const LISTADOS: Record<string, Listado> = { Risaralda: risaralda };

/** Municipios donde la gobernación calculó los precios sin ajuste en el área urbana. */
const SIN_AJUSTE: Record<string, string[]> = { Risaralda: ["Pereira"] };
const MAX_ITEMS = 6;
const CODIGO = /^(G-\d{2}-\d{2}|\d{1,2}[-.]\d{2}[-.]\d{2,3})$/i;
const vacias = new Set(["de", "del", "la", "el", "los", "las", "y", "para", "en", "con", "a", "o", "x", "por", "sin", "incluye"]);

const palabras = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^a-z0-9]+/).filter(Boolean);
const raiz = (p: string) => (p.length > 4 ? p.replace(/(es|s)$/, "") : p);
const miles = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const decimal = (n: number) => String(n).replace(".", ",");

export const departamentosConPreciosUnitarios = () => Object.keys(LISTADOS);

/** El departamento del proyecto, a partir del municipio o del departamento escrito. */
export function departamentoDe({ municipio, departamento }: { municipio?: string; departamento?: string }) {
  if (municipio) {
    const encontrado = municipioConsultable(municipio, departamento);
    if (!encontrado.nombre || !encontrado.departamento) throw new Error(`No se reconoce el municipio ${municipio}. Escríbelo como en la DIVIPOLA`);
    return { municipio: encontrado.nombre, departamento: encontrado.departamento };
  }
  const nombre = departamento ? departamentoConsultable(departamento).nombre : null;
  if (!nombre) throw new Error(`Indica el municipio o el departamento del proyecto${departamento ? `: no se reconoce ${departamento}` : ""}`);
  return { municipio: null, departamento: nombre };
}

/** Una palabra buscada coincide por prefijo, salvo los números, que deben ser iguales: 4 no es 40. */
const coincide = (buscada: string, propias: string[]) => propias.some((p) => (/^\d+$/.test(buscada) ? p === buscada : p.startsWith(buscada)));

/**
 * Ítems por código o por palabras. Con tres o más palabras tolera que falte
 * una de cada tres, porque el listado escribe distinto lo que el presupuesto
 * pide (20,7 MPa y no 21 MPa). Primero los que más palabras tienen en la descripción.
 */
export function buscarItemsApu(listado: Listado, consulta: string): Item[] {
  const codigo = consulta.trim();
  if (CODIGO.test(codigo)) {
    const normal = codigo.toUpperCase().replaceAll(".", "-").replace(/^0(?=\d-)/, "");
    return listado.items.filter((i) => i.codigo === normal);
  }
  const buscadas = [...new Set(palabras(consulta).filter((p) => !vacias.has(p)).map(raiz))];
  if (!buscadas.length) return [];
  const minimo = buscadas.length - Math.floor(buscadas.length / 3);
  return listado.items.flatMap((item) => {
    const descripcion = palabras(item.descripcion).map(raiz);
    const resto = palabras(`${item.subcapitulo} ${item.capitulo}`).map(raiz);
    const enDescripcion = buscadas.filter((b) => coincide(b, descripcion)).length;
    const total = buscadas.filter((b) => coincide(b, descripcion) || coincide(b, resto)).length;
    return total >= minimo ? [{ item, total, enDescripcion }] : [];
  }).sort((a, b) => b.total - a.total || b.enDescripcion - a.enDescripcion || a.item.descripcion.length - b.item.descripcion.length)
    .map((r) => r.item);
}

function texto(listado: Listado, item: Item, municipio: string | null) {
  const fuente = listado.fuentes[item.fuente];
  const ajuste = municipio && !SIN_AJUSTE[listado.departamento]?.includes(municipio)
    ? [`El proyecto está en ${municipio}: el precio se calculó en ${SIN_AJUSTE[listado.departamento]?.join(", ")} y hay que ajustarlo, sobre todo por transporte.`]
    : [];
  const lineas = [
    `Precios unitarios de referencia de la ${listado.entidad}. ${fuente.titulo}, archivo ${fuente.archivo}, precios de ${fuente.vigencia}, versión del ${fuente.fecha}.`,
    ...listado.notas,
    ...ajuste,
    `Ítem ${item.codigo} ${item.descripcion}. Capítulo ${item.subcapitulo || item.capitulo}.`,
    `Valor unitario: $ ${miles(item.valor)} por ${item.unidad}, costo directo sin AIU.`,
    "Análisis del precio unitario:",
    "| Código | Insumo | Unidad | Cantidad | Valor unitario | Desperdicio o rendimiento | Parcial |",
    ...item.componentes.map(([codigo, descripcion, unidad, cantidad, valor, rendimiento, parcial]) =>
      `| ${codigo} | ${descripcion} | ${unidad} | ${decimal(Number(cantidad))} | ${miles(Number(valor))} | ${decimal(Number(rendimiento))} | ${miles(Number(parcial))} |`),
    `| Total | | ${item.unidad} | | | | ${miles(item.valor)} |`,
  ];
  return lineas.join("\n");
}

/** Un documento por ítem, listo para entregar como evidencia, con su análisis completo. */
export function consultarPreciosUnitarios(filtros: { consulta: string; municipio?: string; departamento?: string }) {
  const ubicacion = departamentoDe(filtros);
  const listado = LISTADOS[ubicacion.departamento];
  if (!listado) {
    throw new Error(`No hay listado de precios unitarios cargado para ${ubicacion.departamento}. ` +
      `Hay para ${departamentosConPreciosUnitarios().join(", ")}: puedes consultarlo como referencia regional indicando ese departamento y sin municipio`);
  }
  const coincidencias = buscarItemsApu(listado, filtros.consulta);
  const documentos: DocumentoWeb[] = coincidencias.slice(0, MAX_ITEMS).map((item) => ({
    url: listado.pagina,
    titulo: `Precios unitarios ${listado.entidad}`,
    paginas: [texto(listado, item, ubicacion.municipio)],
    pdf: false,
  }));
  return { ...ubicacion, documentos, omitidos: Math.max(0, coincidencias.length - documentos.length) };
}
