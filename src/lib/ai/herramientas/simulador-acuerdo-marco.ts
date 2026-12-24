import "server-only";
import acuerdo from "../../../../contenido/acuerdos-marco/dotaciones-escolares-iii.json";
import { REGION_NACIONAL, tramosDe } from "./acuerdos-marco";

/**
 * La cuenta del simulador de Colombia Compra Eficiente para Dotaciones
 * Escolares III (macros `menorvalor` y `pasarVrResumenCotizacion` de la
 * versión 15). Una cotización es de un segmento y una región. Gana el
 * proveedor que ofrece todos los ítems en todas las zonas con el menor total,
 * no el más barato de cada ítem. Los gravámenes se cargan dividiendo el precio
 * por uno menos su porcentaje, y el IVA es el 19 % del subtotal.
 */

export type LineaPedida = { codigo: string; cantidad: number };
export type EntregaPedida = { municipio: string; departamento?: string; lineas: LineaPedida[] };

export type LineaCotizada = {
  codigo: string;
  nombre: string;
  nivel: string;
  cantidad: number;
  /** Precio del proveedor elegido, sin IVA ni gravámenes. */
  precio: number;
  /** El «Precio Máximo» del simulador: el precio con los gravámenes cargados. */
  precioMaximo: number;
  valor: number;
};
export type EntregaCotizada = { municipio: string; departamento: string; zona: number; lineas: LineaCotizada[] };
export type CotizacionSimulador = {
  segmento: string;
  region: string;
  proveedor: string;
  gravamenes: number;
  entregas: EntregaCotizada[];
  subtotal: number;
  iva: number;
  total: number;
  /** Todos los que ofrecen el pedido completo, del menor al mayor total con IVA. */
  proveedores: { nombre: string; total: number }[];
};
/** Una región en la que ningún proveedor ofrece el pedido completo, con los ítems que nadie ofrece allí. */
export type RegionSinOferta = { region: string; itemsSinOferta: string[] };
export type ResultadoSimulador = { segmento: string; cotizaciones: CotizacionSimulador[]; sinOferta: RegionSinOferta[] };

type Item = (typeof acuerdo.items)[number];
const porCodigo = new Map(acuerdo.items.map((i) => [i.codigo, i]));

/** Como ROUND(x, 2) de Excel para valores positivos. */
export const centavos = (n: number) => Math.round((n + Number.EPSILON * n) * 100) / 100;

function ofertasDe(item: Item, region: string, zona: number) {
  const precios: Partial<Record<string, Partial<Record<string, number[][]>>>> = item.precios;
  return new Map((precios[region]?.[String(zona)] ?? []).map(([proveedor, precio]) => [proveedor, precio]));
}

/** El pedido separado por segmento, con las líneas repetidas de una entrega sumadas. */
function porSegmento(entregas: readonly EntregaPedida[]) {
  const segmentos = new Map<string, { municipio: string; departamento: string; tramos: { region: string; zona: number }[]; lineas: Map<string, number> }[]>();
  for (const entrega of entregas) {
    const lugar = tramosDe(entrega.municipio, entrega.departamento);
    const propias = new Map<string, Map<string, number>>();
    for (const { codigo, cantidad } of entrega.lineas) {
      const item = porCodigo.get(codigo);
      if (!item) throw new Error(`El catálogo no tiene el ítem ${codigo}. Búscalo con consultar_acuerdo_marco`);
      if (!Number.isInteger(cantidad) || cantidad < 1) throw new Error(`La cantidad del ítem ${codigo} debe ser un entero mayor que cero`);
      const lineas = propias.get(item.segmento) ?? new Map<string, number>();
      lineas.set(codigo, (lineas.get(codigo) ?? 0) + cantidad);
      propias.set(item.segmento, lineas);
    }
    for (const [segmento, lineas] of propias) segmentos.set(segmento, [...(segmentos.get(segmento) ?? []), { ...lugar, lineas }]);
  }
  return segmentos;
}

function cotizarEnRegion(
  segmento: string,
  region: string,
  entregas: { municipio: string; departamento: string; zona: number; lineas: Map<string, number> }[],
  gravamenes: number,
): CotizacionSimulador | RegionSinOferta {
  const filas = entregas.flatMap((e) =>
    [...e.lineas].map(([codigo, cantidad]) => ({ cantidad, item: porCodigo.get(codigo)!, ofertas: ofertasDe(porCodigo.get(codigo)!, region, e.zona) })),
  );
  const completos = acuerdo.proveedores.flatMap((nombre, i) => {
    if (!filas.every((f) => f.ofertas.has(i))) return [];
    const bruto = filas.reduce((t, f) => t + f.ofertas.get(i)! * f.cantidad, 0);
    const subtotal = centavos(filas.reduce((t, f) => t + centavos(centavos(f.ofertas.get(i)! / (1 - gravamenes)) * f.cantidad), 0));
    return [{ i, nombre, bruto, total: centavos(subtotal + centavos(subtotal * 0.19)) }];
  });
  if (!completos.length) {
    return { region, itemsSinOferta: [...new Set(filas.filter((f) => !f.ofertas.size).map((f) => `${f.item.codigo} ${f.item.nombre}`))] };
  }
  // En un empate la macro se queda con el último proveedor de la hoja.
  const ganador = completos.reduce((a, b) => (b.bruto <= a.bruto ? b : a));
  const cotizadas = entregas.map(({ lineas, ...lugar }) => ({
    ...lugar,
    lineas: [...lineas].map(([codigo, cantidad]) => {
      const item = porCodigo.get(codigo)!;
      const precio = ofertasDe(item, region, lugar.zona).get(ganador.i)!;
      const precioMaximo = centavos(precio / (1 - gravamenes));
      return { codigo, nombre: item.nombre, nivel: item.nivel, cantidad, precio, precioMaximo, valor: centavos(precioMaximo * cantidad) };
    }),
  }));
  const subtotal = centavos(cotizadas.flatMap((e) => e.lineas).reduce((t, l) => t + l.valor, 0));
  const iva = centavos(subtotal * 0.19);
  return {
    segmento, region, proveedor: ganador.nombre, gravamenes, entregas: cotizadas,
    subtotal, iva, total: centavos(subtotal + iva),
    proveedores: completos.sort((a, b) => a.bruto - b.bruto).map(({ nombre, total }) => ({ nombre, total })),
  };
}

/**
 * Cotiza el pedido en cada región que sirve a todos sus municipios: la propia,
 * si la comparten, y la Región 8 Nacional. Primero va la del departamento
 * aunque cueste más: es la que se usa por defecto, y la nacional solo si allí
 * nadie ofrece todo el pedido.
 */
export function cotizarSimulador(entregas: readonly EntregaPedida[], gravamenes = 0): ResultadoSimulador[] {
  if (gravamenes < 0 || gravamenes >= 1) throw new Error("Los gravámenes van en fracción, entre 0 y 0.99");
  return [...porSegmento(entregas)].map(([segmento, propias]) => {
    const regiones = propias[0].tramos.map((t) => t.region).filter((r) => propias.every((e) => e.tramos.some((t) => t.region === r)));
    const cotizaciones: CotizacionSimulador[] = [];
    const sinOferta: RegionSinOferta[] = [];
    for (const region of regiones) {
      const r = cotizarEnRegion(
        segmento,
        region,
        propias.map(({ tramos, ...e }) => ({ ...e, zona: tramos.find((t) => t.region === region)!.zona })),
        gravamenes,
      );
      if ("proveedor" in r) cotizaciones.push(r);
      else sinOferta.push(r);
    }
    return { segmento, cotizaciones: cotizaciones.sort((a, b) => Number(a.region === REGION_NACIONAL) - Number(b.region === REGION_NACIONAL) || a.total - b.total), sinOferta };
  });
}
