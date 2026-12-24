import { normalizarNombre } from "./organizar-expediente";
import type { TablaEnCeldas } from "./tablas";

/** Una condición sobre una columna: la celda contiene todas esas palabras. */
export type Condicion = { columna: string; contiene: string };

export type PedidoCalculo = {
  /** Solo las filas que contienen estas palabras en cualquier celda. */
  filas?: string;
  /** Solo las filas cuya celda de cada columna contiene esas palabras. */
  donde?: Condicion[];
  /** Columnas a sumar. */
  sumar?: string[];
  /** Columna por la que se agrupan el conteo y las sumas. */
  agruparPor?: string;
  /** Columna cuyos valores se listan de las filas contadas. Sin ella, la primera. */
  listar?: string;
};

export type Suma = {
  total: number;
  /** Celdas vacías: cuentan como 0. */
  vacias: number;
  /** Celdas con texto que no es un número: no suman. Hasta cinco ejemplos. */
  noNumericas: string[];
};

export type ResultadoCalculo = {
  filas: number;
  valores: string[];
  /** Cuántos valores no se listaron por el tope. */
  valoresOmitidos?: number;
  sumas?: Record<string, Suma>;
  grupos?: { valor: string; filas: number; sumas?: Record<string, number> }[];
  /** Filas de total o subtotal que no se contaron ni sumaron: su primera celda. */
  filasDeTotal?: string[];
  /** La hoja tenía más filas de las que se extrajeron: el resultado es parcial. */
  parcial?: true;
};

/** Valores que se listan por tabla, y grupos que se devuelven. */
export const MAX_VALORES = 60;
const MAX_NO_NUMERICAS = 5;

/**
 * El número de una celda. Acepta miles con punto o coma ("3.255", "3,255") y
 * decimales con coma o punto ("267,3", "267.3"). Un punto seguido de tres
 * cifras se lee como separador de miles, salvo después de un cero ("0.500"
 * es medio). Vacía es null. NaN si no es número.
 */
export function numero(celda: string): number | null {
  const t = celda.replace(/[\s$%]/g, "");
  if (!t) return null;
  if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(t)) return Number(t.replace(/,/g, ""));
  if (/^-?\d+([.,]\d+)?$/.test(t)) return Number(t.replace(",", "."));
  return NaN;
}

const palabras = (s: string) => normalizarNombre(s).split(" ").filter(Boolean);

/** Si la celda tiene todas las palabras, completas: "X (2)" contiene "x", "200" no contiene "20". */
function celdaContiene(celda: string, buscado: string) {
  const propias = new Set(palabras(celda));
  return palabras(buscado).every((p) => propias.has(p));
}

/** Si alguna celda de la fila tiene todas esas palabras completas, repartidas o no. */
function filaContiene(fila: readonly string[], buscado: readonly string[]) {
  const propias = new Set(fila.flatMap(palabras));
  return buscado.every((p) => propias.has(p));
}

/** Si alguna fila de la tabla contiene esas palabras, con el mismo criterio que `filas` en `calcularTabla`. */
export function tieneFilasCon(tabla: TablaEnCeldas, filas: string) {
  const buscado = palabras(filas);
  return tabla.filas.some((f) => !esFilaDeTotal(f) && filaContiene(f, buscado));
}

/** La tabla solo con las filas que contienen esas palabras, con el mismo criterio que `filas` en `calcularTabla`. */
export function conFilas(tabla: TablaEnCeldas, filas: string): TablaEnCeldas {
  const buscado = palabras(filas);
  return { ...tabla, filas: tabla.filas.filter((f) => filaContiene(f, buscado)) };
}

/**
 * Una fila de total o subtotal: su primera celda con texto empieza por
 * "total", "subtotal" o "gran total". Sumarla con las demás cuenta dos veces.
 */
export function esFilaDeTotal(fila: readonly string[]) {
  const primera = fila.find((c) => c.trim());
  return !!primera && /^(sub ?|gran )?total(es)?( |$)/.test(normalizarNombre(primera));
}

/** El índice de una columna por su nombre: igual sin tildes ni mayúsculas, o que lo contenga si es una sola. */
export function columnaDe(columnas: readonly string[], nombre: string): number | { error: string } {
  const buscado = normalizarNombre(nombre);
  const normales = columnas.map(normalizarNombre);
  const exacta = normales.indexOf(buscado);
  if (exacta >= 0) return exacta;
  const parciales = normales.flatMap((c, i) => (buscado && c.includes(buscado) ? [i] : []));
  if (parciales.length === 1) return parciales[0];
  return {
    error: parciales.length
      ? `La columna "${nombre}" coincide con varias: ${parciales.map((i) => columnas[i]).join(", ")}. Usa el nombre completo.`
      : `La tabla no tiene la columna "${nombre}".`,
  };
}

/**
 * Cuenta, suma y agrupa las filas de una tabla en código. Hugo leía las
 * filas y sumaba él: con las 45 sedes de Santa Rosa dio 599 equipos y son 602.
 */
export function calcularTabla(tabla: TablaEnCeldas, pedido: PedidoCalculo): ResultadoCalculo | { error: string; columnas: string[] } {
  const indice = (nombre: string) => columnaDe(tabla.columnas, nombre);
  const fallo = (r: number | { error: string }) => (typeof r === "number" ? null : { error: r.error, columnas: tabla.columnas });

  const condiciones: { i: number; contiene: string }[] = [];
  for (const c of pedido.donde ?? []) {
    const i = indice(c.columna);
    if (typeof i !== "number") return fallo(i)!;
    condiciones.push({ i, contiene: c.contiene });
  }
  const sumadas: { nombre: string; i: number }[] = [];
  for (const nombre of pedido.sumar ?? []) {
    const i = indice(nombre);
    if (typeof i !== "number") return fallo(i)!;
    sumadas.push({ nombre: tabla.columnas[i], i });
  }
  const grupo = pedido.agruparPor ? indice(pedido.agruparPor) : null;
  if (grupo !== null && typeof grupo !== "number") return fallo(grupo)!;
  const listada = pedido.listar ? indice(pedido.listar) : 0;
  if (typeof listada !== "number") return fallo(listada)!;

  const filtro = pedido.filas ? palabras(pedido.filas) : [];
  const deTotal: string[] = [];
  const elegidas = tabla.filas.filter((fila) => {
    if (filtro.length && !filaContiene(fila, filtro)) return false;
    if (!condiciones.every(({ i, contiene }) => celdaContiene(fila[i] ?? "", contiene))) return false;
    if (esFilaDeTotal(fila)) {
      deTotal.push(fila.find((c) => c.trim())!);
      return false;
    }
    return true;
  });

  const valores = elegidas.map((f) => f[listada] ?? "").filter(Boolean);
  const resultado: ResultadoCalculo = { filas: elegidas.length, valores: valores.slice(0, MAX_VALORES) };
  if (valores.length > MAX_VALORES) resultado.valoresOmitidos = valores.length - MAX_VALORES;
  if (deTotal.length) resultado.filasDeTotal = deTotal.slice(0, MAX_NO_NUMERICAS);
  if (tabla.recortada) resultado.parcial = true;

  if (sumadas.length) {
    resultado.sumas = Object.fromEntries(sumadas.map(({ nombre, i }) => {
      const suma: Suma = { total: 0, vacias: 0, noNumericas: [] };
      for (const fila of elegidas) {
        const n = numero(fila[i] ?? "");
        if (n === null) suma.vacias++;
        else if (Number.isNaN(n)) {
          if (suma.noNumericas.length < MAX_NO_NUMERICAS) suma.noNumericas.push(fila[i]);
        } else suma.total += n;
      }
      suma.total = redondear(suma.total);
      return [nombre, suma];
    }));
  }

  if (grupo !== null) {
    const grupos = new Map<string, { filas: number; sumas: Record<string, number> }>();
    for (const fila of elegidas) {
      const valor = fila[grupo] || "(vacío)";
      const g = grupos.get(valor) ?? { filas: 0, sumas: Object.fromEntries(sumadas.map((s) => [s.nombre, 0])) };
      g.filas++;
      for (const { nombre, i } of sumadas) {
        const n = numero(fila[i] ?? "");
        if (n !== null && !Number.isNaN(n)) g.sumas[nombre] = redondear(g.sumas[nombre] + n);
      }
      grupos.set(valor, g);
    }
    resultado.grupos = [...grupos].slice(0, MAX_VALORES).map(([valor, g]) => (sumadas.length ? { valor, ...g } : { valor, filas: g.filas }));
  }
  return resultado;
}

/** Sin el ruido de los decimales binarios (0,1 + 0,2). */
const redondear = (n: number) => Math.round(n * 1e6) / 1e6;

/** Un total que sale de una tabla aunque no esté escrito en ella. */
export type TotalDeTabla = { valor: number; descripcion: string };

/**
 * Los totales de una tabla: cuántas filas tiene y cuánto suma cada columna de
 * números. Una columna con algún texto que no es número no se suma.
 */
export function totalesDeTabla(tabla: TablaEnCeldas): TotalDeTabla[] {
  const filas = tabla.filas.filter((f) => !esFilaDeTotal(f));
  const parcial = tabla.recortada ? ", con la hoja recortada al extraerla" : "";
  const totales: TotalDeTabla[] = [{ valor: filas.length, descripcion: `la tabla tiene ${filas.length} filas${parcial}` }];
  tabla.columnas.forEach((columna, i) => {
    const valores = filas.map((f) => numero(f[i] ?? "")).filter((n) => n !== null);
    if (valores.length < 2 || valores.some((n) => Number.isNaN(n))) return;
    const valor = redondear(valores.reduce((t, n) => t + n, 0));
    totales.push({ valor, descripcion: `suma de la columna "${columna}" en ${filas.length} filas${parcial}` });
  });
  return totales;
}
