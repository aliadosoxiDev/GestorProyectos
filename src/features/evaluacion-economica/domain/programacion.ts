import type { Presupuesto } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { presupuestoSinTotal } from "./flujo";

/** Diferencia en pesos que se tolera entre las fuentes y el total, por redondeo. */
const TOLERANCIA = 1;

export type Financiacion = {
  /** El total del presupuesto, o null si le faltan cifras. */
  total: number | null;
  /** Lo que suman las fuentes que dicen cuánto aportan. */
  suma: number;
  porVigencia: { vigencia: number; valor: number }[];
  /** Fuentes que no dicen cuánto aportan. */
  sinValor: number;
  /** Si las fuentes, todas con valor, suman el total del presupuesto. */
  cuadra: boolean;
};

/** Cuánto aporta cada vigencia y si las fuentes suman el valor total del proyecto. */
export function revisarFinanciacion(modelo: ModeloMga, presupuesto: Presupuesto | null): Financiacion {
  const fuentes = modelo.programacion.fuentes;
  const total = presupuesto && !presupuestoSinTotal(presupuesto) ? calcularPresupuesto(presupuesto).total : null;
  const conValor = fuentes.filter((f) => f.valor.valor !== null);
  const suma = conValor.reduce((a, f) => a + f.valor.valor!, 0);
  const vigencias = [...new Set(conValor.map((f) => f.vigencia))].sort((a, b) => a - b);
  return {
    total,
    suma,
    porVigencia: vigencias.map((vigencia) => ({ vigencia, valor: conValor.filter((f) => f.vigencia === vigencia).reduce((a, f) => a + f.valor.valor!, 0) })),
    sinValor: fuentes.length - conValor.length,
    cuadra: total !== null && fuentes.length > 0 && conValor.length === fuentes.length && Math.abs(suma - total) <= TOLERANCIA,
  };
}

export type Regionalizacion = {
  municipios: { municipio: string; valor: number }[];
  /** Costos directos que no se pueden atribuir a un municipio con las cantidades. */
  sinRegionalizar: number;
  /** Gerencia, interventoría, pólizas, fiducia, contingente y gastos financieros. */
  transversales: number;
  total: number;
};

/**
 * El valor del proyecto por municipio, calculado con las mismas cantidades del
 * presupuesto: una partida repartida entre sitios va a sus municipios en
 * proporción a las cantidades. Una partida sin repartir va al municipio de
 * los sitios de su producto cuando es uno solo. Lo demás queda sin
 * regionalizar, y los costos transversales van aparte porque no hay una regla
 * de reparto, salvo que todo lo directo caiga en un mismo municipio. Null si
 * el presupuesto no tiene total.
 */
export function regionalizar(modelo: ModeloMga, presupuesto: Presupuesto | null): Regionalizacion | null {
  if (!presupuesto || presupuestoSinTotal(presupuesto)) return null;
  const calculo = calcularPresupuesto(presupuesto);
  const municipioDe = new Map(modelo.sitios.map((s) => [s.id, s.municipio]));
  const porMunicipio = new Map<string, number>();
  const sumar = (municipio: string, valor: number) => porMunicipio.set(municipio, (porMunicipio.get(municipio) ?? 0) + valor);
  const todos = new Set(modelo.sitios.map((s) => s.municipio));
  let sinRegionalizar = 0;

  for (const c of calculo.componentes) {
    const sitios = modelo.preparacion.productos.filter((p) => p.componenteId === c.id).flatMap((p) => p.sitioIds);
    const deProducto = new Set(sitios.flatMap((s) => (municipioDe.has(s) ? [municipioDe.get(s)!] : [])));
    const unico = deProducto.size === 1 ? [...deProducto][0] : todos.size === 1 ? [...todos][0] : null;
    for (const p of c.partidas) {
      const filas = (p.distribucion ?? []).filter((f) => f.cantidad > 0 && municipioDe.has(f.sitioId));
      const cantidad = p.cantidad ?? 0;
      const repartido = filas.reduce((a, f) => a + f.cantidad, 0);
      const total = p.total + p.aiu;
      let resto = total;
      if (cantidad > 0 && filas.length > 0 && repartido <= cantidad * (1 + 1e-9)) {
        for (const f of filas) {
          const valor = (total * f.cantidad) / cantidad;
          sumar(municipioDe.get(f.sitioId)!, valor);
          resto -= valor;
        }
      }
      if (resto > TOLERANCIA / 100) {
        if (unico) sumar(unico, resto);
        else sinRegionalizar += resto;
      }
    }
  }

  let transversales = calculo.total - calculo.costosDirectos;
  if (porMunicipio.size === 1 && sinRegionalizar === 0) {
    sumar([...porMunicipio.keys()][0], transversales);
    transversales = 0;
  }
  return {
    municipios: [...porMunicipio].map(([municipio, valor]) => ({ municipio, valor })).sort((a, b) => b.valor - a.valor),
    sinRegionalizar,
    transversales,
    total: calculo.total,
  };
}
