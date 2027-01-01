/** Las fórmulas y los valores guardados salen de la misma cuenta. */
export type TipoColumna = "texto" | "numero" | "pesos" | "porcentaje" | "fecha";

/** Lo que va en una celda ya resuelta. */
export type Dato = { texto: string } | { numero: number } | null;
export type CeldaCalculo = Dato | { formula: string; valor: number | null };

type Funcion = "SUM" | "AVERAGE" | "MIN" | "MAX";
type Nodo =
  | { tipo: "numero"; valor: number }
  | { tipo: "columna"; indice: number }
  | { tipo: "redondeo"; nombre: "ROUND" | "ROUNDUP"; de: Nodo; decimales: number }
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
  const piezas = formula.trim().replace(/^=/, "").replace(/\x3B/g, ",").match(/\{[^}]*\}|\d+(?:\.\d+)?%?|[\p{L}.]+|[-+*/(),]|\S/gu) ?? [];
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
    const clave = plano(pieza);
    if (/^(round(?:up)?|redondear(?:\.mas)?)$/.test(clave)) {
      tomar("(");
      const de = suma();
      tomar(",");
      const negativo = piezas[i] === "-";
      if (negativo) i++;
      if (!/^\d+$/.test(piezas[i])) return falla("indica los decimales con un entero");
      const decimales = Number(piezas[i++]) * (negativo ? -1 : 1);
      tomar(")");
      return { tipo: "redondeo", nombre: /up$|mas$/.test(clave) ? "ROUNDUP" : "ROUND", de, decimales };
    }
    const nombre = FUNCIONES[clave];
    if (!nombre) return falla(`no reconozco "${pieza}". Usa los títulos entre llaves, + - * / y SUMA, PROMEDIO, MIN, MAX, REDONDEAR o REDONDEAR.MAS`);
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
    case "redondeo":
    case "menos": return dependencias(n.de);
    case "operacion": return [...dependencias(n.a), ...dependencias(n.b)];
    case "funcion": return n.columnas;
  }
}

/** Excel redondea los empates alejándose de cero, también para negativos. */
function redondear(x: number, d: number, arriba: boolean) {
  const mover = (v: number, lugares: number) => {
    const [base, exponente] = v.toExponential().split("e");
    return Number(base + "e" + (Number(exponente) + lugares));
  };
  // El residuo binario de 0.1 + 0.2 no debe subir 0.3 a 0.4 en ROUNDUP.
  const magnitud = mover(Number(Math.abs(x).toPrecision(15)), d);
  if (!Number.isFinite(magnitud)) return x;
  const entero = arriba ? Math.ceil(magnitud) : Math.round(magnitud);
  return entero === 0 ? 0 : Math.sign(x) * mover(entero, -d);
}

/** Si el operando derecho de + o - es una casilla directa para llenar que puede quedar vacía. */
const esOpcionalEn = (n: Extract<Nodo, { tipo: "operacion" }>, columnas: readonly ColumnaCalculo[]) =>
  (n.signo === "+" || n.signo === "-") && dependencias(n.a).length > 0 && n.b.tipo === "columna" && Boolean(columnas[n.b.indice].llenar) && !columnas[n.b.indice].formula;

/** Una sola visita decide tanto el valor guardado como las guardas que usará Excel al editar. */
function resolver(nodo: Nodo, columnas: readonly ColumnaCalculo[], fila: number, datos: readonly Dato[], valor: (i: number) => number | null) {
  const ref = (i: number) => letraColumna(i) + fila;
  const obligatorias = new Set<string>();
  const condiciones = new Set<string>();

  function cuenta(n: Nodo): { texto: string; resultado: number | null } {
    switch (n.tipo) {
      case "numero": return { texto: String(n.valor), resultado: n.valor };
      case "columna":
        obligatorias.add(ref(n.indice));
        return { texto: ref(n.indice), resultado: valor(n.indice) };
      case "redondeo": {
        const a = cuenta(n.de);
        const r = a.resultado === null ? null : redondear(a.resultado, n.decimales, n.nombre === "ROUNDUP");
        return { texto: `${n.nombre}(${a.texto},${n.decimales})`, resultado: Number.isFinite(r) ? r : null };
      }
      case "menos": {
        const a = cuenta(n.de);
        return { texto: `-(${a.texto})`, resultado: a.resultado === null ? null : -a.resultado };
      }
      case "operacion": {
        const a = cuenta(n.a);
        const b = n.b;
        let derecha;
        if (esOpcionalEn(n, columnas) && b.tipo === "columna") {
          const texto = ref(b.indice);
          condiciones.add(`OR(ISBLANK(${texto}),ISNUMBER(${texto}))`);
          derecha = { texto, resultado: datos[b.indice] == null ? 0 : valor(b.indice) };
        } else derecha = cuenta(b);
        const x = a.resultado, y = derecha.resultado;
        const r = x === null || y === null ? null : n.signo === "+" ? x + y : n.signo === "-" ? x - y : n.signo === "*" ? x * y : x / y;
        return { texto: `(${a.texto}${n.signo}${derecha.texto})`, resultado: Number.isFinite(r) ? r : null };
      }
      case "funcion": {
        const refs = n.columnas.map(ref).join(",");
        condiciones.add(`COUNT(${refs})>0`);
        const valores = n.columnas.map(valor).filter((v) => v !== null);
        const suma = valores.reduce((a, b) => a + b, 0);
        const resultado = !valores.length ? null : n.nombre === "MIN" ? Math.min(...valores) : n.nombre === "MAX" ? Math.max(...valores) : n.nombre === "SUM" ? suma : suma / valores.length;
        return { texto: `${n.nombre}(${refs})`, resultado };
      }
    }
  }

  const { texto, resultado } = cuenta(nodo);
  if (obligatorias.size) condiciones.add(`COUNT(${[...obligatorias].join(",")})=${obligatorias.size}`);
  const condicion = condiciones.size > 1 ? `AND(${[...condiciones].join(",")})` : [...condiciones][0];
  const operacion = texto.startsWith("(") ? texto.slice(1, -1) : texto;
  const segura = `IFERROR(${operacion},"")`;
  return { formula: condicion ? `IF(${condicion},${segura},"")` : segura, valor: resultado };
}

/**
 * Lectura histórica para certificados y libros anteriores: "$1.467.000",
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

export type ColumnaCalculo = { titulo: string; llenar?: boolean; tipo: TipoColumna; formula?: string; sumar?: boolean };

/** Letras de la columna de Excel, desde 0. */
export function letraColumna(indice: number): string {
  let letras = "";
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) letras = String.fromCharCode(65 + ((n - 1) % 26)) + letras;
  return letras;
}

export function formulasDe(columnas: readonly ColumnaCalculo[]) {
  const titulos = columnas.map((c) => c.titulo);
  const repetido = titulos.find((t, i) => titulos.findIndex((o) => plano(o) === plano(t)) !== i);
  if (repetido) throw new FormulaInvalidaError(`Hay dos columnas llamadas "${repetido}". Cada título va una vez.`);
  const formulas = columnas.map((c) => (c.formula ? leerFormula(c.formula, titulos) : null));
  const sumaTexto = columnas.find((c) => c.sumar && (c.tipo === "texto" || c.tipo === "fecha"));
  if (sumaTexto) throw new FormulaInvalidaError(`"${sumaTexto.titulo}" es de ${sumaTexto.tipo} y no se puede sumar.`);

  const visitadas = new Set<number>();
  const enCurso = new Set<number>();
  function comprobarCiclos(i: number) {
    if (enCurso.has(i)) throw new FormulaInvalidaError(`La fórmula de "${titulos[i]}" depende de sí misma.`);
    if (visitadas.has(i)) return;
    enCurso.add(i);
    if (formulas[i]) for (const j of dependencias(formulas[i]!)) comprobarCiclos(j);
    enCurso.delete(i);
    visitadas.add(i);
  }
  columnas.forEach((_, i) => comprobarCiclos(i));

  const esIndiceFila = (t: string) => /^(?:n[°º.]?|no\.?|#|num(?:ero)?|item)$/.test(plano(t));
  const esCantidad = (t: string) =>
    /\b(?:cant(?:idad(?:es)?)?|unds?|unidad(?:es)?|equipos?|articulos?|bultos?|cajas?|viajes?|mes(?:es)?|dias?|horas?|semanas?|anos?|jornadas?|personas?|beneficiarios?|estudiantes?|sedes?|kits?|piezas?|lotes?|servicios?|sesiones?|visitas?|raciones?|ejemplares?|pasajes?|cupos?|(?:numero|nro|total)\s+de)\b/.test(plano(t));
  const unitario = (i: number) => (/\b(?:unitari[oa]|por unidad|[vp]\.? ?u)\b|c\/u|\/\s*und\b/.test(plano(titulos[i]))) && ["pesos", "numero"].includes(columnas[i].tipo);
  const numeros = columnas.flatMap((c, i) => (c.tipo === "numero" && !unitario(i) && !esIndiceFila(c.titulo) ? [i] : []));
  const cantidades = numeros.filter((i) => esCantidad(titulos[i]));
  const esNumero = new Set(numeros);

  const cacheNumero = new Map<number, boolean>();
  const dependeDeNumeroCol = (i: number): boolean => {
    if (cacheNumero.has(i)) return cacheNumero.get(i)!;
    const f = formulas[i];
    const r = esNumero.has(i) || (f ? dependeDeNumero(f) : false);
    cacheNumero.set(i, r);
    return r;
  };
  const dependeDeNumero = (n: Nodo): boolean => {
    switch (n.tipo) {
      case "numero": return false;
      case "columna": return dependeDeNumeroCol(n.indice);
      case "menos":
      case "redondeo": return dependeDeNumero(n.de);
      case "operacion": return dependeDeNumero(n.a) || dependeDeNumero(n.b);
      case "funcion": return n.columnas.some(dependeDeNumeroCol);
    }
  };

  const cacheUnitario = new Map<number, boolean>();
  const llevaUnitarioCol = (i: number): boolean => {
    if (cacheUnitario.has(i)) return cacheUnitario.get(i)!;
    const f = formulas[i];
    const r = f ? llevaUnitario(f) : unitario(i);
    cacheUnitario.set(i, r);
    return r;
  };
  const llevaUnitario = (n: Nodo): boolean => {
    switch (n.tipo) {
      case "numero": return false;
      case "columna": return llevaUnitarioCol(n.indice);
      case "menos":
      case "redondeo": return llevaUnitario(n.de);
      case "funcion": return n.columnas.some(llevaUnitarioCol);
      case "operacion":
        if (n.signo === "*") return (llevaUnitario(n.a) && !dependeDeNumero(n.b)) || (llevaUnitario(n.b) && !dependeDeNumero(n.a));
        if (n.signo === "/") return llevaUnitario(n.a);
        return llevaUnitario(n.a) || llevaUnitario(n.b);
    }
  };

  const sinCantidad = columnas.filter((c, i) => c.sumar && cantidades.length > 0 && llevaUnitarioCol(i));
  if (sinCantidad.length) {
    const nombres = sinCantidad.map((c) => `"${c.titulo}"`).join(", ");
    const conQue = numeros.length === 1 && cantidades.length === 1 ? ` por "${titulos[cantidades[0]]}"` : " por la columna de cantidad correspondiente";
    throw new FormulaInvalidaError(`Se suman valores por unidad en ${nombres}. Multiplica${conQue} antes de sumar o quita "sumar" de esas columnas.`);
  }
  return formulas;
}

/** Casillas para llenar que solo aparecen como sumando o sustraendo opcional: cualquier texto deja la fila sin total. */
function soloOpcionalesDe(columnas: readonly ColumnaCalculo[], formulas: readonly (Nodo | null)[]): ReadonlySet<number> {
  const obligatorias = new Set<number>();
  const opcionales = new Set<number>();
  const visitar = (n: Nodo) => {
    switch (n.tipo) {
      case "columna": obligatorias.add(n.indice); break;
      case "menos":
      case "redondeo": visitar(n.de); break;
      case "operacion":
        visitar(n.a);
        if (esOpcionalEn(n, columnas) && n.b.tipo === "columna") opcionales.add(n.b.indice);
        else visitar(n.b);
        break;
      case "numero":
      case "funcion": break;
    }
  };
  for (const f of formulas) if (f) visitar(f);
  return new Set([...opcionales].filter((i) => !obligatorias.has(i)));
}

export function calcularHoja(columnas: readonly ColumnaCalculo[], filas: readonly (readonly Dato[])[], primeraFila: number) {
  const formulas = formulasDe(columnas);
  const soloOpcionales = soloOpcionalesDe(columnas, formulas);
  const valores: (number | null)[][] = [];
  const celdas = filas.map((fila, k) => {
    const resueltas = new Map<number, ReturnType<typeof resolver>>();
    const valor = (i: number): number | null => {
      const f = formulas[i];
      if (!f) {
        const dato = fila[i];
        return dato && "numero" in dato ? dato.numero : null;
      }
      if (!resueltas.has(i)) resueltas.set(i, resolver(f, columnas, primeraFila + k, fila, valor));
      return resueltas.get(i)!.valor;
    };
    valores.push(columnas.map((_, i) => valor(i)));
    return columnas.map((_, i): CeldaCalculo => resueltas.get(i) ?? fila[i] ?? null);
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
  return { celdas, total, soloOpcionales };
}

const CON_IVA = /\bcon (?:el )?iva\b|\biva incluido\b/;
/** Lo que queda de un valor de $1 si solo se saca el IVA, sumando hasta tres valores (precio, flete, instalación). */
const SOLO_IVA = [0.19, 0.05].flatMap((tarifa) => [1, 2, 3].map((n) => tarifa * n));

/**
 * Columnas «con IVA» que solo dan el IVA: multiplican por la tarifa y no suman el valor. Las calcula con $1 en cada
 * dato, porque en un cuadro para cotizar las casillas van vacías y la cifra mala solo se ve cuando el proveedor lo llena.
 */
export function soloDanElIva(columnas: readonly ColumnaCalculo[]): string[] {
  const titulos = columnas.map((c) => plano(c.titulo));
  const desdeOtraConIva = (formula: string) => [...formula.matchAll(/\{([^}]*)\}/g)].some(([, t]) => CON_IVA.test(plano(t)));
  const revisar = columnas.flatMap((c, i) => (c.formula && CON_IVA.test(titulos[i]) && !desdeOtraConIva(c.formula) ? [i] : []));
  if (!revisar.length) return [];
  const deUno = columnas.map((c, i): Dato => {
    if (c.formula || c.tipo === "texto" || c.tipo === "fecha") return null;
    return { numero: c.tipo !== "porcentaje" ? 1 : /\biva\b|\btarifa\b/.test(titulos[i]) ? 0.19 : 0 };
  });
  const [fila] = calcularHoja(columnas, [deUno], 1).celdas;
  return revisar.flatMap((i) => {
    const c = fila[i];
    return c && "formula" in c && c.valor !== null && SOLO_IVA.some((s) => Math.abs(s - c.valor!) < 1e-9) ? [columnas[i].titulo] : [];
  });
}

/** Filas con cuentas que se le devuelven a Hugo: más le llenan el contexto. */
const MAX_FILAS_CON_CUENTAS = 40;

/**
 * Lo que da cada fórmula y cada total de las hojas, con el nombre de su fila. Hugo escribe las fórmulas y no ve su
 * resultado: contestó con una cifra que sacó aparte y el Excel traía otra. Lo que nadie ha llenado no sale.
 */
export function cuentasDe(hojas: readonly { nombre: string; columnas: readonly ColumnaCalculo[]; filas: readonly (readonly Dato[])[] }[]) {
  let quedan = MAX_FILAS_CON_CUENTAS;
  return hojas.flatMap(({ nombre, columnas, filas }) => {
    const { celdas, total } = calcularHoja(columnas, filas, 1);
    const conValor = (fila: readonly CeldaCalculo[]) =>
      Object.fromEntries(fila.flatMap((c, i) => (c && "formula" in c && c.valor !== null ? [[columnas[i].titulo, Math.round(c.valor * 100) / 100]] : [])));
    const lineas = celdas
      .map((fila, k) => ({ fila: filas[k].flatMap((d) => (d && "texto" in d ? [d.texto] : [])).slice(0, 2).join(" ").slice(0, 90) || `Fila ${k + 1}`, ...conValor(fila) }))
      .filter((l) => Object.keys(l).length > 1);
    const visibles = lineas.slice(0, Math.max(0, quedan));
    quedan -= visibles.length;
    const totales = total ? conValor(total) : {};
    if (!visibles.length && !Object.keys(totales).length) return [];
    return [{ hoja: nombre, ...(visibles.length && { filas: visibles }), ...(lineas.length > visibles.length && { filasSinMostrar: lineas.length - visibles.length }), ...(Object.keys(totales).length && { total: totales }) }];
  });
}

export type FormulaVacia = {
  fila: number;
  columna: string;
  faltan: string[];
  motivo: "vacia" | "texto" | "division_cero";
  operacion: "suma" | "resta" | "otra";
  afectaSumadas: string[];
};

const tieneSigno = (n: Nodo, signo: "+" | "-"): boolean => {
  switch (n.tipo) {
    case "operacion": return n.signo === signo || tieneSigno(n.a, signo) || tieneSigno(n.b, signo);
    case "menos":
    case "redondeo": return tieneSigno(n.de, signo);
    default: return false;
  }
};

const dependeDeCol = (origen: number, destino: number, directas: readonly (readonly number[])[], vistas = new Set<number>()): boolean => {
  if (vistas.has(origen)) return false;
  vistas.add(origen);
  return directas[origen].some((j) => j === destino || dependeDeCol(j, destino, directas, vistas));
};

/**
 * Filas donde Hugo dio datos pero una fórmula raíz quedó vacía mientras otras filas de la misma columna sí dan valor.
 * No cuenta casillas que llena otra persona (`llenar`) ni filas de capítulo o título sin números en las entradas.
 */
export function formulasVaciasEnHoja(columnas: readonly ColumnaCalculo[], filas: readonly (readonly Dato[])[]): FormulaVacia[] {
  const formulas = formulasDe(columnas);
  const { celdas, soloOpcionales } = calcularHoja(columnas, filas, 1);
  const conValor = new Set(
    columnas.flatMap((c, i) => (c.formula && celdas.some((f) => { const v = f[i]; return Boolean(v && "formula" in v && v.valor !== null); }) ? [i] : [])),
  );
  if (!conValor.size) return [];

  const directas = formulas.map((f) => (f ? [...new Set(dependencias(f))] : []));
  const entradas = (i: number, vistas = new Set<number>()): number[] => {
    if (vistas.has(i)) return [];
    vistas.add(i);
    return formulas[i] ? [...new Set(directas[i].flatMap((j) => entradas(j, vistas)))] : [i];
  };
  const entradasDe = columnas.map((_, i) => (formulas[i] ? entradas(i) : []));
  const operacionDe = formulas.map((f): FormulaVacia["operacion"] => (!f ? "otra" : tieneSigno(f, "-") ? "resta" : tieneSigno(f, "+") ? "suma" : "otra"));
  // Columnas de ofertas comparadas en PROMEDIO/MIN/MAX: que un proveedor no cotice un ítem deja vacío solo su total propio.
  const enComparativo = new Set<number>();
  const marcarComparativo = (n: Nodo) => {
    if (n.tipo === "funcion" && n.nombre !== "SUM") n.columnas.forEach((j) => enComparativo.add(j));
    else if (n.tipo === "operacion") { marcarComparativo(n.a); marcarComparativo(n.b); }
    else if (n.tipo === "menos" || n.tipo === "redondeo") marcarComparativo(n.de);
  };
  for (const f of formulas) if (f) marcarComparativo(f);

  const hallazgos: FormulaVacia[] = [];
  for (let k = 0; k < filas.length; k++) {
    const fila = filas[k];
    const vaciaEn = (i: number) => {
      const c = celdas[k][i];
      return Boolean(c && "formula" in c && c.valor === null);
    };
    for (let i = 0; i < columnas.length; i++) {
      if (!conValor.has(i) || !vaciaEn(i)) continue;
      // Solo reporta la fórmula raíz en esta fila: las que caen por cascada van listadas en `afectaSumadas`.
      if (directas[i].some((j) => Boolean(formulas[j]) && vaciaEn(j))) continue;
      const ins = entradasDe[i];
      // Sin ningún dato numérico en las entradas es una fila de capítulo, título o sin ofertas.
      if (!ins.some((j) => { const d = fila[j]; return Boolean(d && "numero" in d); })) continue;
      // Si falta o tiene texto una casilla obligatoria que llena quien recibe el archivo, quedar vacía es lo esperado.
      if (ins.some((j) => columnas[j].llenar && !soloOpcionales.has(j) && (!fila[j] || "texto" in fila[j]!))) continue;

      const vacias = ins.filter((j) => !columnas[j].llenar && fila[j] == null);
      const conTexto = ins.filter((j) => !columnas[j].llenar && fila[j] != null && "texto" in fila[j]!);
      // Un total individual `{Cantidad} * {Proveedor}` cuando ese proveedor no cotizó un ítem de un comparativo no es un error de fórmula.
      if (operacionDe[i] === "otra" && (vacias.length || conTexto.length) && [...vacias, ...conTexto].every((j) => enComparativo.has(j))) continue;
      const motivo: FormulaVacia["motivo"] = vacias.length ? "vacia" : conTexto.length ? "texto" : "division_cero";
      const afectaSumadas = columnas.flatMap((c, j) => (c.sumar && vaciaEn(j) && (j === i || dependeDeCol(j, i, directas)) ? [c.titulo] : []));
      if (!afectaSumadas.length) continue;
      hallazgos.push({
        fila: k + 1,
        columna: columnas[i].titulo,
        faltan: (vacias.length ? vacias : conTexto).map((j) => columnas[j].titulo),
        motivo,
        operacion: operacionDe[i],
        afectaSumadas,
      });
    }
  }
  return hallazgos;
}
