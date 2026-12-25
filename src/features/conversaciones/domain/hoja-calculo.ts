/**
 * Las cuentas de los Excel que entrega Hugo. Hugo escribe la fórmula de una
 * columna con los títulos de las otras (`{Cantidad} * {Valor unitario}`) y el
 * código la convierte en la fórmula de cada fila y calcula su valor: así la
 * cifra que se ve en la vista previa es la misma que da Excel. Pura, para
 * poder probarla.
 */

export type TipoColumna = "texto" | "numero" | "pesos" | "porcentaje";

/** Lo que va en una celda ya resuelta. */
export type CeldaCalculo = { texto: string } | { numero: number } | { formula: string; valor: number | null } | null;

type Funcion = "SUM" | "AVERAGE" | "MIN" | "MAX";
type Nodo =
  | { tipo: "numero"; valor: number }
  | { tipo: "columna"; indice: number }
  | { tipo: "menos"; de: Nodo }
  | { tipo: "operacion"; signo: "+" | "-" | "*" | "/"; a: Nodo; b: Nodo }
  | { tipo: "funcion"; nombre: Funcion; columnas: number[] };

const FUNCIONES: Record<string, Funcion> = {
  suma: "SUM", sum: "SUM",
  promedio: "AVERAGE", average: "AVERAGE",
  min: "MIN", minimo: "MIN",
  max: "MAX", maximo: "MAX",
};

export const plano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Una fórmula que no se entiende o nombra una columna que no está: Hugo lee el mensaje y la corrige. */
export class FormulaInvalidaError extends Error {}

/** Lee la fórmula de una columna. Los nombres entre llaves se buscan sin tildes ni mayúsculas. */
export function leerFormula(formula: string, titulos: readonly string[]): Nodo {
  const piezas = formula.trim().replace(/^=/, "").replace(/\x3B/g, ",").match(/\{[^}]*\}|\d+(?:\.\d+)?%?|[\p{L}]+|[-+*/(),]|\S/gu) ?? [];
  let i = 0;
  const falla = (motivo: string): never => {
    throw new FormulaInvalidaError(`La fórmula "${formula}" no sirve: ${motivo}`);
  };
  const tomar = (esperado: string) => {
    if (piezas[i] !== esperado) falla(`falta "${esperado}"`);
    i++;
  };
  const columna = (pieza: string): number => {
    const nombre = pieza.slice(1, -1);
    const indice = titulos.findIndex((t) => plano(t) === plano(nombre));
    return indice >= 0 ? indice : falla(`no hay una columna "${nombre}". Las columnas son: ${titulos.join(", ")}`);
  };

  const factor = (): Nodo => {
    const pieza = piezas[i];
    if (pieza === undefined) return falla("está incompleta");
    i++;
    if (pieza === "-") return { tipo: "menos", de: factor() };
    if (pieza === "(") {
      const dentro = suma();
      tomar(")");
      return dentro;
    }
    if (pieza.startsWith("{") && pieza.endsWith("}")) return { tipo: "columna", indice: columna(pieza) };
    if (/^\d/.test(pieza)) return { tipo: "numero", valor: pieza.endsWith("%") ? Number(pieza.slice(0, -1)) / 100 : Number(pieza) };
    const nombre = FUNCIONES[plano(pieza)];
    if (!nombre) return falla(`no reconozco "${pieza}". Usa los títulos entre llaves, + - * / y SUMA, PROMEDIO, MIN o MAX`);
    tomar("(");
    const columnas: number[] = [];
    for (;;) {
      const c = piezas[i++];
      if (!c?.startsWith("{") || !c.endsWith("}")) return falla(`${nombre} solo recibe títulos de columnas entre llaves`);
      columnas.push(columna(c));
      if (piezas[i] !== ",") break;
      i++;
    }
    tomar(")");
    return { tipo: "funcion", nombre, columnas };
  };
  const producto = (): Nodo => {
    let a = factor();
    while (piezas[i] === "*" || piezas[i] === "/") a = { tipo: "operacion", signo: piezas[i++] as "*" | "/", a, b: factor() };
    return a;
  };
  const suma = (): Nodo => {
    let a = producto();
    while (piezas[i] === "+" || piezas[i] === "-") a = { tipo: "operacion", signo: piezas[i++] as "+" | "-", a, b: producto() };
    return a;
  };

  const nodo = suma();
  if (i < piezas.length) falla(`sobra "${piezas[i]}"`);
  return nodo;
}

/** Las columnas de las que depende una fórmula. */
function dependencias(n: Nodo): number[] {
  switch (n.tipo) {
    case "numero": return [];
    case "columna": return [n.indice];
    case "menos": return dependencias(n.de);
    case "operacion": return [...dependencias(n.a), ...dependencias(n.b)];
    case "funcion": return n.columnas;
  }
}

/** El valor de una fórmula en una fila, o null si le falta un dato. Una función usa los que haya. */
function evaluar(n: Nodo, valor: (columna: number) => number | null): number | null {
  switch (n.tipo) {
    case "numero": return n.valor;
    case "columna": return valor(n.indice);
    case "menos": {
      const v = evaluar(n.de, valor);
      return v === null ? null : -v;
    }
    case "operacion": {
      const a = evaluar(n.a, valor);
      const b = evaluar(n.b, valor);
      if (a === null || b === null) return null;
      const r = n.signo === "+" ? a + b : n.signo === "-" ? a - b : n.signo === "*" ? a * b : a / b;
      return Number.isFinite(r) ? r : null;
    }
    case "funcion": {
      const valores = n.columnas.map(valor).filter((v) => v !== null);
      if (!valores.length) return null;
      if (n.nombre === "MIN") return Math.min(...valores);
      if (n.nombre === "MAX") return Math.max(...valores);
      const total = valores.reduce((a, b) => a + b, 0);
      return n.nombre === "SUM" ? total : total / valores.length;
    }
  }
}

function textoExcel(n: Nodo, ref: (columna: number) => string): string {
  switch (n.tipo) {
    case "numero": return String(n.valor);
    case "columna": return ref(n.indice);
    case "menos": return `-(${textoExcel(n.de, ref)})`;
    case "operacion": return `(${textoExcel(n.a, ref)}${n.signo}${textoExcel(n.b, ref)})`;
    case "funcion": return `${n.nombre}(${n.columnas.map(ref).join(",")})`;
  }
}

/** Lo que tiene que estar lleno para que la fórmula dé un número, como condiciones de Excel. */
function condiciones(n: Nodo, ref: (columna: number) => string): string[] {
  switch (n.tipo) {
    case "numero": return [];
    case "columna": return [`COUNT(${ref(n.indice)})=1`];
    case "menos": return condiciones(n.de, ref);
    case "operacion": return [...condiciones(n.a, ref), ...condiciones(n.b, ref)];
    case "funcion": return [`COUNT(${n.columnas.map(ref).join(",")})>0`];
  }
}

/** La fórmula de Excel de una fila. Queda en blanco, y no en cero ni en error, mientras falte un dato. */
export function formulaDeFila(n: Nodo, ref: (columna: number) => string): string {
  const faltan = [...new Set(condiciones(n, ref))];
  const cuenta = `IFERROR(${textoExcel(n, ref)},"")`;
  if (!faltan.length) return cuenta;
  return `IF(${faltan.length === 1 ? faltan[0] : `AND(${faltan.join(",")})`},${cuenta},"")`;
}

/**
 * El número de una celda como lo escribe Hugo o el equipo: "$1.467.000",
 * "1467000.5", "2.948,5", "19%". Null si no es un número. Un solo punto con
 * tres cifras detrás es de miles, como se escribe en Colombia.
 */
export function numeroDe(texto: string, tipo: TipoColumna): number | null {
  const limpio = texto.replace(/[$\s]|COP/gi, "");
  if (!/^-?\d[\d.,]*%?$/.test(limpio)) return null;
  const conSigno = limpio.endsWith("%");
  let cifra = limpio.replace("%", "");
  if (cifra.includes(",") && cifra.lastIndexOf(",") > cifra.lastIndexOf(".")) {
    // Coma al final: decimal, salvo que separe miles (1,467,000).
    cifra = /^-?\d{1,3}(,\d{3}){2,}$/.test(cifra) ? cifra.replace(/,/g, "") : cifra.replace(/\./g, "").replace(",", ".");
  } else if (cifra.includes(",")) {
    cifra = cifra.replace(/,/g, "");
  } else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(cifra)) {
    cifra = cifra.replace(/\./g, "");
  }
  const n = Number(cifra);
  if (!Number.isFinite(n)) return null;
  return conSigno || (tipo === "porcentaje" && Math.abs(n) > 1) ? n / 100 : n;
}

export type ColumnaCalculo = { titulo: string; tipo: TipoColumna; formula?: string; sumar?: boolean };

/** Letras de la columna de Excel, desde 0. */
export function letraColumna(indice: number): string {
  let letras = "";
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) letras = String.fromCharCode(65 + ((n - 1) % 26)) + letras;
  return letras;
}

/**
 * Las filas de una hoja con sus fórmulas y valores, y la fila de total si
 * alguna columna se suma. `primeraFila` es el número de Excel de la primera
 * fila de datos.
 */
export function calcularHoja(columnas: readonly ColumnaCalculo[], filas: readonly (readonly string[])[], primeraFila: number) {
  const titulos = columnas.map((c) => c.titulo);
  const repetido = titulos.find((t, i) => titulos.findIndex((o) => plano(o) === plano(t)) !== i);
  if (repetido) throw new FormulaInvalidaError(`Hay dos columnas llamadas "${repetido}". Cada título va una vez.`);
  const formulas = columnas.map((c) => (c.formula ? leerFormula(c.formula, titulos) : null));
  const sumaTexto = columnas.find((c) => c.sumar && c.tipo === "texto");
  if (sumaTexto) throw new FormulaInvalidaError(`"${sumaTexto.titulo}" es de texto y no se puede sumar.`);

  const enCurso = new Set<number>();
  const revisar = (i: number) => {
    const f = formulas[i];
    if (!f) return;
    if (enCurso.has(i)) throw new FormulaInvalidaError(`La fórmula de "${titulos[i]}" depende de sí misma.`);
    enCurso.add(i);
    dependencias(f).forEach(revisar);
    enCurso.delete(i);
  };
  columnas.forEach((_, i) => revisar(i));

  const valores: (number | null)[][] = [];
  const celdas = filas.map((fila, k) => {
    const numeros = columnas.map((c, i) => (formulas[i] || c.tipo === "texto" ? null : numeroDe(fila[i] ?? "", c.tipo)));
    const valor = (i: number): number | null => {
      const f = formulas[i];
      return f ? evaluar(f, valor) : numeros[i];
    };
    valores.push(columnas.map((_, i) => valor(i)));
    return columnas.map((_, i): CeldaCalculo => {
      const f = formulas[i];
      if (f) return { formula: formulaDeFila(f, (c) => `${letraColumna(c)}${primeraFila + k}`), valor: valor(i) };
      const n = numeros[i];
      if (n !== null) return { numero: n };
      const t = (fila[i] ?? "").trim();
      return t ? { texto: t } : null;
    });
  });

  const total =
    filas.length > 0 && columnas.some((c) => c.sumar)
      ? columnas.map((c, i): CeldaCalculo => {
          if (!c.sumar) return null;
          const letra = letraColumna(i);
          const rango = `${letra}${primeraFila}:${letra}${primeraFila + filas.length - 1}`;
          const llenos = valores.map((v) => v[i]).filter((v) => v !== null);
          // En blanco mientras nadie haya llenado la columna: un total en cero parece una cotización de cero pesos.
          return { formula: `IF(COUNT(${rango})=0,"",SUM(${rango}))`, valor: llenos.length ? llenos.reduce((a, b) => a + b, 0) : null };
        })
      : null;
  return { celdas, total };
}
