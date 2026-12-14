import indices from "../../contenido/indices-dane.json";

export type Serie = keyof typeof indices;
export type Referencia = { fuente: string; valor: number; mes?: string };
export type Muestra = { serie?: Serie; destino?: string; referencias: Referencia[] };

/** Percentiles inclusivos por interpolación lineal, como en Licitarus. */
export function estadisticas(valores: number[]) {
  if (!valores.length || valores.some((v) => !Number.isFinite(v) || v <= 0)) throw new Error("Se necesitan precios positivos");
  const orden = [...valores].sort((a, b) => a - b);
  const n = orden.length;
  const percentil = (p: number) => {
    const pos = (n - 1) * p;
    const base = Math.floor(pos);
    return orden[base] + (orden[Math.ceil(pos)] - orden[base]) * (pos - base);
  };
  const media = orden.reduce((t, v) => t + v, 0) / n;
  const desviacion = n > 1 ? Math.sqrt(orden.reduce((t, v) => t + (v - media) ** 2, 0) / (n - 1)) : null;
  const q1 = percentil(0.25);
  const q3 = percentil(0.75);
  const ric = q3 - q1;
  const limites = n >= 4 ? { inferior: q1 - 1.5 * ric, superior: q3 + 1.5 * ric } : null;
  return {
    n, minimo: orden[0], maximo: orden[n - 1], media, mediana: percentil(0.5), q1, q3, ric,
    desviacion, coeficienteVariacion: desviacion === null ? null : desviacion / media, limites,
  };
}

function indice(serie: Serie, mes: string) {
  const valores: Record<string, number> = indices[serie].valores;
  if (!Object.hasOwn(valores, mes)) {
    throw new Error(`Sin índice ${serie} para ${mes}. Disponible de ${Object.keys(valores)[0]} a ${indices[serie].corte}`);
  }
  return valores[mes];
}

/** Todas las referencias deben usar la misma unidad, moneda y base de IVA. No extrapola meses. */
export function compararMercado({ serie, destino, referencias }: Muestra) {
  if (!serie && (destino || referencias.some((r) => r.mes))) throw new Error("Para comparar meses indica la serie del DANE");
  const corte = serie ? destino ?? indices[serie].corte : null;
  const base = serie && corte ? { serie, mes: corte, indice: indice(serie, corte), url: indices[serie].url, hoja: indices[serie].hoja } : null;
  const vistas = new Set<string>();
  const filas = referencias.map((r) => {
    const clave = r.fuente.trim().toLowerCase();
    if (!clave || vistas.has(clave)) throw new Error("Identifica cada referencia con una fuente distinta");
    vistas.add(clave);
    if (base && !r.mes) throw new Error("Cada precio histórico necesita su mes de origen");
    if (base && r.mes && r.mes > base.mes) throw new Error("El precio es posterior al mes de destino");
    const origen = base && r.mes ? indice(base.serie, r.mes) : null;
    const factor = base && origen ? base.indice / origen : 1;
    const comparable = Math.round(r.valor * factor * 100) / 100;
    return { ...r, indiceOrigen: origen, factor, comparable };
  });
  const resumen = estadisticas(filas.map((r) => r.comparable));
  const rango = resumen.limites;
  return {
    base, resumen,
    filas: filas.map((fila) => ({
      ...fila,
      atipico: !rango ? null : fila.comparable < rango.inferior ? "bajo" : fila.comparable > rango.superior ? "alto" : null,
    })),
  };
}
