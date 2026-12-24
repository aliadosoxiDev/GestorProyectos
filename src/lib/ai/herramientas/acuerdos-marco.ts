import "server-only";
import acuerdo from "../../../../contenido/acuerdos-marco/dotaciones-escolares-iii.json";
import { municipioConsultable } from "@/lib/territorio";
import type { DocumentoWeb } from "./lectura-web";

/**
 * Precios del Acuerdo Marco Dotaciones Escolares III de Colombia Compra
 * Eficiente (`pnpm acuerdos:actualizar`). Cada proveedor tiene un precio techo
 * por región y zona de entrega, antes de IVA y con transporte, entrega e
 * instalación incluidos, según la minuta del acuerdo. Un municipio compra en su región
 * y en la Región 8 Nacional, cada una con la zona que le asigna el Anexo 3.
 */

type Item = (typeof acuerdo.items)[number];
type Tramo = { region: string; zona: number };

/** De dónde salen los precios y de cuándo son. */
export const ACUERDO_MARCO = { catalogo: acuerdo.catalogo, actualizacion: acuerdo.actualizacion };

/** El código del ítem que describe un documento de `consultarAcuerdoMarco`. */
export const codigoDelTexto = (documento: string) => documento.match(/Ítem (\d{3}) /)?.[1];

/** Sirve a todos los municipios del país, además de la región de su departamento. */
export const REGION_NACIONAL = "Región 8 - Nacional";

const MAX_ITEMS = 6;
const BOGOTA = "Bogotá, D.C.";
const vacias = new Set(["de", "del", "la", "el", "los", "las", "y", "para", "en", "con", "a", "o", "x"]);

const palabras = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^a-z0-9]+/).filter(Boolean);
const raiz = (p: string) => (p.length > 4 ? p.replace(/(es|s)$/, "") : p);
const miles = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

function mediana(valores: number[]) {
  const medio = Math.floor(valores.length / 2);
  return valores.length % 2 ? valores[medio] : Math.round((valores[medio - 1] + valores[medio]) / 2);
}

/** Región propia y Región 8 Nacional del municipio, con la zona de cada una. Bogotá suma su región SED. */
export function tramosDe(municipio: string, departamento?: string): { municipio: string; departamento: string; tramos: Tramo[] } {
  const encontrado = municipioConsultable(municipio, departamento);
  if (!encontrado.nombre || !encontrado.departamento) throw new Error(`No se reconoce el municipio ${municipio}. Escríbelo como en la DIVIPOLA`);
  const zonas = (acuerdo.zonas as Record<string, Record<string, number[]>>)[encontrado.departamento]?.[encontrado.nombre];
  const region = (acuerdo.regiones as Record<string, number>)[encontrado.departamento];
  if (!zonas || !region) throw new Error(`El Anexo 3 del acuerdo no asigna zona de entrega a ${encontrado.nombre} (${encontrado.departamento})`);
  const tramos = [{ region: `Región ${region}`, zona: zonas[0] }, { region: REGION_NACIONAL, zona: zonas[1] }];
  if (encontrado.departamento === BOGOTA) tramos.push({ region: "Bogotá D.C.", zona: 1 });
  return { municipio: encontrado.nombre, departamento: encontrado.departamento, tramos };
}

/** Ítems por código o por palabras: todas deben aparecer en el nombre, la composición o el segmento. Primero los que las tienen en el nombre. */
export function buscarItems(consulta: string): Item[] {
  const codigo = consulta.trim().match(/^\d{3}$/)?.[0];
  if (codigo) return acuerdo.items.filter((i) => i.codigo === codigo);
  const buscadas = palabras(consulta).filter((p) => !vacias.has(p)).map(raiz);
  if (!buscadas.length) return [];
  const puntuados = acuerdo.items.map((item) => {
    const nombre = palabras(item.nombre).map(raiz);
    const resto = palabras(`${item.detalle} ${item.segmento}`).map(raiz);
    const enNombre = buscadas.filter((b) => nombre.some((p) => p.startsWith(b))).length;
    const total = buscadas.filter((b) => nombre.some((p) => p.startsWith(b)) || resto.some((p) => p.startsWith(b))).length;
    return { item, enNombre, total };
  });
  let elegidos = puntuados.filter((r) => r.total === buscadas.length);
  // Una palabra que el catálogo no usa ("aula bachillerato secundaria") no debe dejar la consulta vacía: valen los nombres con más palabras, al menos dos.
  if (!elegidos.length) {
    const mejor = Math.max(...puntuados.map((r) => r.enNombre));
    if (mejor >= 2) elegidos = puntuados.filter((r) => r.enNombre === mejor);
  }
  return elegidos.sort((a, b) => b.enNombre - a.enNombre || a.item.nombre.length - b.item.nombre.length).map((r) => r.item);
}

const fila = (region: string, zona: string, valores: number[]) =>
  `| ${region} | ${zona} | ${valores.length} | ${miles(valores[0])} | ${miles(mediana(valores))} | ${miles(valores.at(-1)!)} |`;

/** Ofertas por proveedor, al peso como en la minuta. Quien está en su región y en la nacional cuenta una vez, con su menor precio. */
function porProveedor(ofertas: number[][]) {
  const menores = new Map<number, number>();
  for (const [proveedor, valor] of ofertas) menores.set(proveedor, Math.min(Math.round(valor), menores.get(proveedor) ?? Infinity));
  return [...menores.values()].sort((a, b) => a - b);
}

function texto(item: Item, filas: { tramo: Tramo; ofertas: number[][] }[]) {
  const segmento = item.segmento.replace(/^\d+\.\s*/, "");
  const lineas = [
    `${acuerdo.nombre} (${acuerdo.codigo}). Precios del catálogo actualizados el ${acuerdo.actualizacion}.`,
    "Cada valor es el precio techo de un proveedor, en pesos, antes de IVA y con transporte, entrega e instalación incluidos.",
    `Ítem ${item.codigo} ${item.nombre}. Nivel ${item.nivel.toLowerCase()}, segmento ${segmento}.`,
    ...(item.detalle && item.detalle !== item.nombre ? [`Composición: ${item.detalle}`] : []),
    "| Región del catálogo | Zona | Proveedores | Mínimo | Mediana | Máximo |",
    ...filas.map(({ tramo, ofertas }) => fila(tramo.region, `Zona ${tramo.zona}`, porProveedor(ofertas))),
    // Los proveedores de la región y los nacionales cotizan en el mismo municipio: todas sus ofertas compiten.
    ...(filas.length > 1 ? [fila("Todas las ofertas del municipio", "", porProveedor(filas.flatMap((f) => f.ofertas)))] : []),
    ...filas.map(({ tramo, ofertas }) => `Precios de los proveedores en ${tramo.region}, zona ${tramo.zona}: ${porProveedor(ofertas).map(miles).join(", ")}.`),
  ];
  return lineas.join("\n");
}

/**
 * Un documento por ítem con precios en las regiones y zonas del municipio,
 * listo para entregar como evidencia. `sinPrecio` nombra los ítems que
 * coinciden pero no tienen oferta en esa ubicación.
 */
export function consultarAcuerdoMarco({ consulta, municipio, departamento }: { consulta: string; municipio: string; departamento?: string }) {
  const ubicacion = tramosDe(municipio, departamento);
  const documentos: DocumentoWeb[] = [];
  const sinPrecio: string[] = [];
  const coincidencias = buscarItems(consulta);
  for (const item of coincidencias) {
    if (documentos.length === MAX_ITEMS) break;
    const precios: Partial<Record<string, Partial<Record<string, number[][]>>>> = item.precios;
    const filas = ubicacion.tramos.flatMap((tramo) => {
      const ofertas = precios[tramo.region]?.[String(tramo.zona)];
      return ofertas?.length ? [{ tramo, ofertas }] : [];
    });
    if (!filas.length) {
      sinPrecio.push(`${item.codigo} ${item.nombre}`);
      continue;
    }
    documentos.push({ url: acuerdo.catalogo, titulo: `Catálogo ${acuerdo.nombre}`, paginas: [texto(item, filas)], pdf: false });
  }
  return {
    ...ubicacion,
    documentos,
    sinPrecio,
    omitidos: Math.max(0, coincidencias.length - documentos.length - sinPrecio.length),
  };
}
