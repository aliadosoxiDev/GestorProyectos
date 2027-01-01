import { claveEncabezado, codigoComparable, valorAnexo, type Hoja, type Valor } from "@/lib/libros";
import { datoExcel } from "./datos-excel";
import { numeroDe, type ColumnaCalculo } from "./hoja-calculo";

/**
 * Comprueba si las filas que Hugo escribió a mano en `generarExcel` salieron de
 * una tabla de un libro abierto en el turno, y señala filas faltantes del mismo
 * grupo o números copiados distintos de la fuente.
 */

export type LibroAbierto = {
  documento: string;
  /** Lectura perezosa: si Hugo ya vio las hojas, llegan ya leídas; si no, se leen una sola vez al cotejar. */
  hojas: () => readonly Hoja[];
  /** Si el archivo superó el tope de tamaño y no se pudo abrir para cotejar. */
  omitidoPorTamano?: boolean;
};

export type HojaEscrita = {
  nombre: string;
  titulo?: string;
  instrucciones?: readonly string[];
  columnas: readonly ColumnaCalculo[];
  filas: readonly (readonly string[])[];
};

export type HallazgoCotejo = {
  hoja: string;
  documento: string;
  hojaFuente: string;
  grupo?: string;
  faltantes: string[];
  diferencias: string[];
  /** Cifras para una fila que no está en la hoja de donde salió el resto de la columna. */
  sinFuente?: string[];
};

export type ColumnaDiscrepante = {
  columna: string;
  ejemplos: string[];
};

export type CotejoHoja = {
  hoja: string;
  documento: string;
  hojaFuente: string;
  filasComparadas: number;
  /** Columnas numéricas escritas a mano (sin fórmula ni `llenar`) comparadas celda a celda contra la fuente. */
  columnasComparadas: string[];
  /** Columnas numéricas escritas a mano que no se compararon (título distinto, sin datos numéricos o mayoría distinta). */
  columnasSinComparar: string[];
  /** Columnas con el mismo título que la fuente donde la mayoría de las cifras difiere. */
  columnasDiscrepantes: ColumnaDiscrepante[];
};

export type ResultadoCotejo = {
  hallazgos: HallazgoCotejo[];
  /** Hojas en las que el comparador encontró una tabla fuente y comparó filas de verdad. */
  cotejadas: CotejoHoja[];
  /** Documentos abiertos que no se alcanzaron a revisar por tamaño, celdas o tiempo. */
  sinRevisar: string[];
};

export type OpcionesCotejo = {
  limiteMs?: number;
  maxCeldas?: number;
};

const LIMITE_MS_DEFECTO = 150;
const MAX_CELDAS_DEFECTO = 50_000;
const MAX_FILA_ENCABEZADO = 40;
const MAX_EJEMPLOS = 8;

const ES_TOTAL = /^(?:(?:m[aá]s|menos|\+)\s*)?(?:(?:el )?(?:sub ?|gran |valor )?total|promedio|costo directo|(?:el )?iva\b|a\.?i\.?u\.?\b)/i;
const ES_CODIGO_TITULO = /\b(codigo|dane|nit|bpin|id|referencia|sku|placa)\b/;
const ES_NO_AGRUPABLE = /^(?:unidad(?: de medida)?|und\.?|u\.?\s*m\.?|medida|moneda|observacion(?:es)?|notas?|comentarios?)$/;
const ES_INDICE = /^\d+(?:\.\d+)*$/;
const ES_NOMBRE_FILA = /\b(sede|nombre|item|descripcion|producto|equipo|vereda|actividad)\b/;

type TablaFuente = {
  documento: string;
  hoja: string;
  columnas: string[];
  clavesCol: string[];
  filas: Valor[][];
};

function extraerTablas(fuentes: readonly LibroAbierto[], inicio: number, limiteMs: number, maxCeldas: number) {
  const tablas: TablaFuente[] = [];
  const sinRevisar: string[] = [];
  let celdas = 0;

  for (const f of fuentes) {
    if (f.omitidoPorTamano) {
      sinRevisar.push(f.documento);
      continue;
    }
    if (performance.now() - inicio > limiteMs || celdas > maxCeldas) {
      sinRevisar.push(f.documento);
      continue;
    }
    let hojas: readonly Hoja[];
    try {
      hojas = f.hojas();
    } catch {
      sinRevisar.push(f.documento);
      continue;
    }
    let omitida = false;
    for (const h of hojas) {
      if (performance.now() - inicio > limiteMs || celdas > maxCeldas) {
        omitida = true;
        break;
      }
      const minimo = h.filas.every((fila) => fila.filter((c) => valorAnexo(c) !== null).length <= 2) ? 2 : 3;
      const enc = h.filas.slice(0, MAX_FILA_ENCABEZADO).findIndex((fila) => fila.filter((c) => typeof c === "string" && c.trim()).length >= minimo);
      if (enc < 0) continue;
      const columnas = h.filas[enc].map((c) => String(c ?? "").trim());
      const filas: Valor[][] = [];
      for (let r = enc + 1; r < h.filas.length; r++) {
        celdas += columnas.length;
        if (celdas > maxCeldas || performance.now() - inicio > limiteMs) {
          omitida = true;
          break;
        }
        const vals = columnas.map((_, i) => valorAnexo(h.filas[r][i]));
        const primero = vals.find((v) => v !== null);
        if (primero === undefined) continue;
        if (typeof primero === "string" && ES_TOTAL.test(primero.trim())) continue;
        filas.push(vals);
      }
      if (filas.length >= 2) {
        tablas.push({ documento: f.documento, hoja: h.nombre, columnas, clavesCol: columnas.map(claveEncabezado), filas });
      }
    }
    if (omitida) sinRevisar.push(f.documento);
  }
  return { tablas, sinRevisar };
}

const normalizarId = (v: Valor, esCodigo: boolean) => (esCodigo ? codigoComparable(v) : claveEncabezado(v));

function pareceCodigo(titulo: string, valores: readonly string[]): boolean {
  if (ES_CODIGO_TITULO.test(claveEncabezado(titulo))) return true;
  const noVacios = valores.filter(Boolean);
  return noVacios.length > 0 && noVacios.every((v) => /^\d{5,}$/.test(v.replace(/[\s.\-_/]/g, "")));
}

function pareceIndiceNumerico(valores: readonly string[]): boolean {
  const noVacios = valores.filter(Boolean);
  return noVacios.length > 0 && noVacios.every((v) => ES_INDICE.test(v) && v.length <= 4);
}

function numeroFuente(v: Valor, tipo: "numero" | "pesos" | "porcentaje"): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") return numeroDe(v, tipo);
  return null;
}

/** Cómo se nombra la fila en el aviso: su nombre y, si se identificó por código, el código entre paréntesis. */
function etiquetaFila(fila: readonly Valor[], sId: number, cols: readonly string[], esCodigo: boolean): string {
  const id = String(fila[sId] ?? "").trim();
  if (!esCodigo && id) return id;
  const conLetras = (i: number) => i !== sId && typeof fila[i] === "string" && /\p{L}{2}/u.test(fila[i]);
  const porTitulo = cols.findIndex((c, i) => conLetras(i) && ES_NOMBRE_FILA.test(claveEncabezado(c)));
  const nombreCol = porTitulo >= 0 ? porTitulo : cols.findIndex((_, i) => conLetras(i));
  const texto = nombreCol >= 0 ? String(fila[nombreCol]).trim() : id;
  return id && claveEncabezado(texto) !== claveEncabezado(id) ? `${texto} (${id})` : texto;
}

const coincideColumnaNumerica = (claveGen: string, claveSrc: string) =>
  claveGen === claveSrc || (/^cant(\.|idad)?$/.test(claveGen) && /^cant(\.|idad)?$/.test(claveSrc));

/**
 * Las filas están en otra hoja que las separa a propósito: solo en un listado, por lote, por estado.
 * Una hoja que repite alguna de esta (el listado completo, las que difieren) no las excusa.
 */
function separadasEnOtraHoja(otras: readonly HojaEscrita[], presentes: readonly string[], esCodigo: boolean): (id: string) => boolean {
  const aparte = otras
    .map((h) => new Set(h.filas.flatMap((f) => f.filter((_, i) => h.columnas[i]?.tipo === "texto").map((v) => normalizarId(v, esCodigo)))))
    .filter((ids) => !presentes.some((id) => ids.has(id)));
  return (id) => aparte.some((ids) => ids.has(id));
}

const LIMITE_DICHO = /(?:mas de|menos de|mayor(?:es)? (?:a|de|que)|menor(?:es)? (?:a|de|que)|superior(?:es)? a|inferior(?:es)? a|al menos|minimo|maximo|desde|hasta|[<>≤≥]=?)\s*(?:de |\$ ?)?(\d[\d.,]*)/g;

/** Los topes que la propia hoja declara, como «más de 50 estudiantes» en su título. */
function topesDichos(hoja: HojaEscrita): number[] {
  const texto = claveEncabezado([hoja.nombre, hoja.titulo ?? "", ...(hoja.instrucciones ?? [])].join(" . "));
  return [...texto.matchAll(LIMITE_DICHO)].flatMap((m) => numeroDe(m[1].replace(/[.,]+$/, ""), "numero") ?? []);
}

/** El tope deja de un lado todas las filas copiadas y del otro la que no está: quedó por fuera del filtro. */
const fueraDelTope = (tope: number, copiadas: readonly number[], v: number) =>
  (copiadas.every((c) => c >= tope) && v <= tope && !copiadas.includes(v)) || (copiadas.every((c) => c <= tope) && v >= tope && !copiadas.includes(v));

type IdEscrito = { col: number; esCodigo: boolean; valores: string[] };

const parecidos = (a: number | null, b: number) => a !== null && Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-6);

/** «Matrícula 2026» sale de la columna «Matrícula» de la hoja «2026». */
function tituloConHoja(titulo: string, columna: string, hoja: string): boolean {
  const [t, c, h] = [titulo, columna, hoja].map((x) => claveEncabezado(x).split(" ").filter(Boolean));
  return t.length > c.length && c.length > 0 && c.every((x) => t.includes(x)) && t.every((x) => c.includes(x) || h.includes(x));
}

/**
 * Reconoce por sus datos, no por su título, de qué hoja salió cada columna, y señala la cifra de una fila que esa hoja
 * no trae: con una hoja por año, Hugo repitió en 2026 la matrícula de 2025 de una sede que ya no estaba.
 */
function cifrasSinFuente(gen: HojaEscrita, ids: readonly IdEscrito[], tablas: readonly TablaFuente[], agotado: () => boolean): HallazgoCotejo[] | null {
  const numericas = gen.columnas.flatMap((c, g) => (c.formula || c.llenar || (c.tipo !== "numero" && c.tipo !== "pesos" && c.tipo !== "porcentaje") ? [] : [{ g, tipo: c.tipo, escritos: gen.filas.map((f) => datoExcel(f[g] ?? "", c.tipo)) }]));
  if (!numericas.length || tablas.length < 2) return [];
  for (const { col, esCodigo, valores } of [...ids].sort((a, b) => Number(b.esCodigo) - Number(a.esCodigo))) {
    // En cada tabla, la columna que identifica las mismas filas. Un identificador repetido queda en null: está, pero no se sabe cuál es.
    const conFilas: { tabla: TablaFuente; id: number; n: number; filas: Map<string, number | null> }[] = [];
    for (const tabla of tablas) {
      if (agotado()) return null;
      let mejor: (typeof conFilas)[number] | null = null;
      for (let s = 0; s < tabla.columnas.length; s++) {
        const filas = new Map<string, number | null>();
        tabla.filas.forEach((f, r) => {
          const k = normalizarId(f[s], esCodigo);
          if (k) filas.set(k, filas.has(k) ? null : r);
        });
        const n = valores.filter((v) => typeof filas.get(v) === "number").length;
        if (n > (mejor?.n ?? 0)) mejor = { tabla, id: s, n, filas };
      }
      if (mejor) conFilas.push(mejor);
    }
    if (conFilas.length < 2) continue;

    const fuentes: { g: number; s: number; de: (typeof conFilas)[number]; escritos: (number | null)[]; tipo: "numero" | "pesos" | "porcentaje" }[] = [];
    for (const { g, tipo, escritos } of numericas) {
      const llenas = escritos.filter(Boolean).length;
      let mejor: { s: number; de: (typeof conFilas)[number]; puntaje: number } | null = null;
      for (const de of conFilas) {
        if (agotado()) return null;
        for (let s = 0; s < de.tabla.columnas.length; s++) {
          if (s === de.id) continue;
          const iguales = escritos.filter((v, i): v is number => {
            const r = de.filas.get(valores[i]);
            return Boolean(v) && typeof r === "number" && parecidos(numeroFuente(de.tabla.filas[r][s], tipo), v!);
          });
          const puntaje = iguales.length + de.n / 1e4;
          if (iguales.length >= Math.max(4, 0.8 * llenas) && new Set(iguales).size >= 3 && puntaje > (mejor?.puntaje ?? 0)) mejor = { s, de, puntaje };
        }
      }
      if (mejor) fuentes.push({ g, tipo, escritos, s: mejor.s, de: mejor.de });
    }
    if (!fuentes.length) continue;

    const usadas = new Set(fuentes.map((f) => f.de));
    const titulos = gen.columnas.map((c) => c.titulo);
    return fuentes.flatMap(({ g, s, de, escritos, tipo }) => {
      const sinFuente: string[] = [];
      const diferencias: string[] = [];
      const conHoja = tituloConHoja(titulos[g], de.tabla.columnas[s], de.tabla.hoja);
      escritos.forEach((v, i) => {
        if (!v) return;
        const donde = `${etiquetaFila(gen.filas[i], col, titulos, esCodigo)}, columna "${titulos[g]}"`;
        const r = de.filas.get(valores[i]);
        if (typeof r === "number") {
          const suyo = numeroFuente(de.tabla.filas[r][s], tipo);
          if (conHoja && suyo !== null && !parecidos(suyo, v)) diferencias.push(`${donde} (${v} en vez de ${suyo})`);
          return;
        }
        // Si no está en ningún libro, la dio el equipo. Si viene de otra hoja que no es la de otra columna, es un listado partido en dos.
        const otras = conFilas.filter((t) => t.filas.has(valores[i]));
        const deOtra = otras.some((t) => {
          const fila = t.filas.get(valores[i]);
          return !usadas.has(t) && typeof fila === "number" && t.tabla.filas[fila].some((x) => parecidos(numeroFuente(x, tipo), v));
        });
        if (r === undefined && otras.length && !deOtra) sinFuente.push(`${donde} (${v})`);
      });
      return sinFuente.length || diferencias.length
        ? [{ hoja: gen.nombre, documento: de.tabla.documento, hojaFuente: de.tabla.hoja, faltantes: [], diferencias: diferencias.slice(0, MAX_EJEMPLOS), sinFuente: sinFuente.slice(0, MAX_EJEMPLOS) }]
        : [];
    });
  }
  return [];
}

/**
 * Coteja las hojas escritas por Hugo contra las tablas de los libros que abrió en el turno.
 * Devuelve los hallazgos (filas faltantes del mismo grupo o números alterados) y los libros
 * que no alcanzó a revisar por límite de tiempo, celdas o tamaño.
 */
export function cotejarFilasConFuentes(
  hojas: readonly HojaEscrita[],
  fuentes: readonly LibroAbierto[],
  { limiteMs = LIMITE_MS_DEFECTO, maxCeldas = MAX_CELDAS_DEFECTO }: OpcionesCotejo = {},
): ResultadoCotejo {
  if (!fuentes.length || !hojas.length) return { hallazgos: [], cotejadas: [], sinRevisar: [] };
  const inicio = performance.now();
  const { tablas, sinRevisar } = extraerTablas(fuentes, inicio, limiteMs, maxCeldas);
  const hallazgos: HallazgoCotejo[] = [];
  const cotejadas: CotejoHoja[] = [];

  for (const gen of hojas) {
    if (gen.filas.length < 2) continue;
    if (performance.now() - inicio > limiteMs) {
      for (const f of fuentes) sinRevisar.push(f.documento);
      break;
    }

    const clavesGen = gen.columnas.map((c) => claveEncabezado(c.titulo));
    const idsGen: IdEscrito[] = [];
    for (let g = 0; g < gen.columnas.length; g++) {
      if (gen.columnas[g].tipo !== "texto" || gen.columnas[g].llenar || gen.columnas[g].formula) continue;
      const crudos = gen.filas.map((f) => (f[g] ?? "").trim());
      if (crudos.some((v) => !v) || pareceIndiceNumerico(crudos)) continue;
      const esCodigo = pareceCodigo(gen.columnas[g].titulo, crudos);
      const norm = crudos.map((v) => normalizarId(v, esCodigo));
      if (new Set(norm).size === gen.filas.length) idsGen.push({ col: g, esCodigo, valores: norm });
    }
    if (!idsGen.length) continue;
    const inventadas = cifrasSinFuente(gen, idsGen, tablas, () => performance.now() - inicio > limiteMs);
    if (inventadas) hallazgos.push(...inventadas);
    else for (const t of tablas) sinRevisar.push(t.documento);

    type Coincidencia = { tabla: TablaFuente; gId: number; sId: number; esCodigo: boolean; pares: [number, number][]; puntaje: number };
    let mejor: Coincidencia | null = null;

    for (const tabla of tablas) {
      if (performance.now() - inicio > limiteMs) {
        sinRevisar.push(tabla.documento);
        break;
      }
      // Otras columnas de texto compartidas entre gen y tabla, para desempatar nombres repetidos (p. ej. misma sede en dos municipios).
      const compartidas = clavesGen.flatMap((cg, g) => {
        if (gen.columnas[g].tipo !== "texto") return [];
        const s = tabla.clavesCol.indexOf(cg);
        return s >= 0 ? [[g, s] as const] : [];
      });

      for (const cand of idsGen) {
        const desempate = compartidas.filter(([g]) => g !== cand.col);
        for (let s = 0; s < tabla.columnas.length; s++) {
          const mapa = new Map<string, number[]>();
          for (let r = 0; r < tabla.filas.length; r++) {
            const k = normalizarId(tabla.filas[r][s], cand.esCodigo);
            if (!k) continue;
            const arr = mapa.get(k);
            if (arr) arr.push(r);
            else mapa.set(k, [r]);
          }
          const pares: [number, number][] = [];
          const usados = new Set<number>();
          let ambiguas = 0;
          for (let gr = 0; gr < cand.valores.length; gr++) {
            let hits = mapa.get(cand.valores[gr]);
            if (!hits) continue;
            if (hits.length > 1 && desempate.length) {
              const filtradas = hits.filter((r) => desempate.every(([gc, sc]) => claveEncabezado(gen.filas[gr][gc]) === claveEncabezado(tabla.filas[r][sc])));
              if (filtradas.length === 1) hits = filtradas;
            }
            if (hits.length === 1 && !usados.has(hits[0])) {
              usados.add(hits[0]);
              pares.push([gr, hits[0]]);
            } else {
              ambiguas++;
            }
          }
          if (pares.length < 2 || ambiguas > 0) continue;
          if (pares.length < Math.ceil(gen.filas.length * 0.8)) continue;
          const tituloIgual = clavesGen[cand.col] === tabla.clavesCol[s] ? 1 : 0;
          // Con dos listados de las mismas sedes, la fuente es el que más columnas comparte, y luego el que menos filas deja por fuera.
          const parecido = clavesGen.filter((c) => tabla.clavesCol.includes(c)).length / clavesGen.length - tabla.filas.length / 1e6;
          const puntaje = pares.length * 10 + (cand.esCodigo ? 5 : 0) + tituloIgual * 3 + parecido;
          if (!mejor || puntaje > mejor.puntaje) mejor = { tabla, gId: cand.col, sId: s, esCodigo: cand.esCodigo, pares, puntaje };
        }
      }
    }
    if (!mejor) continue;

    const { tabla, sId, esCodigo, pares } = mejor;
    const emparejadosSrc = new Set(pares.map(([, sr]) => sr));

    // Descarta encabezados de capítulo y pies de tabla: conserva las filas con ID que además llenan al menos
    // una columna numérica presente en todas las filas coincidentes (si el cuadro tiene columnas numéricas).
    const numericasSiempreLlenas = tabla.columnas.flatMap((_, s) =>
      pares.every(([, sr]) => typeof tabla.filas[sr][s] === "number") ? [s] : [],
    );
    const filasValidas = tabla.filas
      .map((_, r) => r)
      .filter((r) =>
        normalizarId(tabla.filas[r][sId], esCodigo) !== "" &&
        (numericasSiempreLlenas.length === 0 || numericasSiempreLlenas.some((s) => tabla.filas[r][s] !== null)),
      );

    // Columnas categóricas (no numéricas ni unidad de medida) donde todas las filas coincidentes comparten el mismo valor.
    const filtros: { col: number; valor: string; muestra: string }[] = [];
    for (let s = 0; s < tabla.columnas.length; s++) {
      if (s === sId || ES_NO_AGRUPABLE.test(tabla.clavesCol[s])) continue;
      const todos = filasValidas.map((r) => tabla.filas[r][s]);
      if (todos.some((v) => typeof v === "number" || v instanceof Date)) continue;
      const distintosTabla = new Set(todos.map((v) => claveEncabezado(v)).filter(Boolean));
      if (distintosTabla.size < 2 || distintosTabla.size >= filasValidas.length) continue;

      const valsMatch = new Set(pares.map(([, sr]) => claveEncabezado(tabla.filas[sr][s])));
      if (valsMatch.size === 1) {
        const unico = [...valsMatch][0];
        if (unico) filtros.push({ col: s, valor: unico, muestra: String(tabla.filas[pares[0][1]][s] ?? "").trim() });
      }
    }

    const filasGrupo = filtros.length
      ? filasValidas.filter((r) => filtros.every((fl) => claveEncabezado(tabla.filas[r][fl.col]) === fl.valor))
      : filasValidas;

    const idFuente = (r: number) => normalizarId(tabla.filas[r][sId], esCodigo);
    const separada = separadasEnOtraHoja(hojas.filter((h) => h !== gen), pares.map(([, sr]) => idFuente(sr)), esCodigo);
    const unica = (id: string) => filasValidas.filter((r) => idFuente(r) === id).length === 1;
    const topes = topesDichos(gen);
    const columnasTope = topes.length
      ? tabla.columnas.flatMap((_, s) => {
          const copiadas = s === sId ? [] : pares.map(([, sr]) => numeroFuente(tabla.filas[sr][s], "numero"));
          return copiadas.length && copiadas.every((v) => v !== null) ? [{ s, copiadas }] : [];
        })
      : [];
    const filtrada = (r: number) => columnasTope.some(({ s, copiadas }) => {
      const v = numeroFuente(tabla.filas[r][s], "numero");
      return v !== null && topes.some((tope) => fueraDelTope(tope, copiadas, v));
    });
    const faltanIdx = filasGrupo.filter((r) => !emparejadosSrc.has(r));
    const totalGrupo = filasGrupo.length;
    const cantidadFaltan = faltanIdx.length;
    const pocasFaltantes = cantidadFaltan >= 1 && pares.length >= 2 && (cantidadFaltan === 1 || (cantidadFaltan <= 3 && cantidadFaltan * 4 <= totalGrupo));
    const faltantes = pocasFaltantes ? faltanIdx.filter((r) => !(unica(idFuente(r)) && separada(idFuente(r))) && !filtrada(r)).slice(0, MAX_EJEMPLOS).map((r) => etiquetaFila(tabla.filas[r], sId, tabla.columnas, esCodigo)) : [];

    // Compara los números copiados en la misma fila y columna cuando la mayoría coincide con la fuente.
    const diferencias: string[] = [];
    const columnasComparadas: string[] = [];
    const columnasSinComparar: string[] = [];
    const columnasDiscrepantes: ColumnaDiscrepante[] = [];
    for (let g = 0; g < gen.columnas.length; g++) {
      const col = gen.columnas[g];
      if (col.formula || col.llenar || (col.tipo !== "numero" && col.tipo !== "pesos" && col.tipo !== "porcentaje")) continue;
      const s = tabla.clavesCol.findIndex((c) => coincideColumnaNumerica(clavesGen[g], c));
      if (s < 0) {
        columnasSinComparar.push(col.titulo);
        continue;
      }

      let iguales = 0;
      let igualesNoCero = 0;
      let noCero = 0;
      let comparables = 0;
      const diffs: string[] = [];
      for (const [gr, sr] of pares) {
        const gVal = datoExcel(gen.filas[gr][g] ?? "", col.tipo);
        const sVal = numeroFuente(tabla.filas[sr][s], col.tipo);
        if (gVal === null || sVal === null) continue;
        comparables++;
        if (sVal !== 0) noCero++;
        if (Math.abs(gVal - sVal) <= Math.max(1e-6, Math.abs(sVal) * 1e-6)) {
          iguales++;
          if (sVal !== 0) igualesNoCero++;
        } else {
          diffs.push(`${etiquetaFila(tabla.filas[sr], sId, tabla.columnas, esCodigo)}, columna "${col.titulo}" (${gVal} en vez de ${sVal})`);
        }
      }
      // Si se reescala toda una columna (p. ej. ×2), los ceros siguen dando 0: exige coincidencias también fuera de cero.
      const esCopia = comparables > 0 && iguales >= Math.ceil(pares.length / 2) && (noCero === 0 || igualesNoCero >= Math.ceil(noCero / 2));
      if (esCopia) {
        columnasComparadas.push(col.titulo);
        if (diffs.length > 0) diferencias.push(...diffs.slice(0, MAX_EJEMPLOS));
      } else {
        columnasSinComparar.push(col.titulo);
        if (diffs.length > 0) columnasDiscrepantes.push({ columna: col.titulo, ejemplos: diffs.slice(0, MAX_EJEMPLOS) });
      }
    }

    cotejadas.push({
      hoja: gen.nombre,
      documento: tabla.documento,
      hojaFuente: tabla.hoja,
      filasComparadas: pares.length,
      columnasComparadas,
      columnasSinComparar,
      columnasDiscrepantes,
    });

    if (faltantes.length || diferencias.length) {
      const grupo = filtros.length ? filtros.map((fl) => `${tabla.columnas[fl.col]} = ${fl.muestra}`).join(", ") : undefined;
      hallazgos.push({ hoja: gen.nombre, documento: tabla.documento, hojaFuente: tabla.hoja, grupo, faltantes, diferencias });
    }
  }

  return { hallazgos, cotejadas, sinRevisar: [...new Set(sinRevisar)] };
}

/** Frases cortas para mostrarle al equipo o devolverle a Hugo cuando faltan filas o cambia un número copiado. */
export function lineasDeCotejo(hallazgos: readonly HallazgoCotejo[]): string[] {
  const lineas: string[] = [];
  for (const h of hallazgos) {
    const origen = `${h.documento} (${h.hojaFuente}${h.grupo ? `, ${h.grupo}` : ""})`;
    if (h.faltantes.length) {
      const n = h.faltantes.length;
      lineas.push(`En la hoja "${h.hoja}" ${n === 1 ? "falta 1 fila" : `faltan ${n} filas`} de ${origen}: ${h.faltantes.join(", ")}.`);
    }
    if (h.diferencias.length) {
      lineas.push(`En la hoja "${h.hoja}" hay cifras distintas de ${origen}: ${h.diferencias.join(", ")}.`);
    }
    if (h.sinFuente?.length) {
      const una = h.sinFuente.length === 1;
      lineas.push(`En la hoja "${h.hoja}" ${una ? "esta cifra no está" : "estas cifras no están"} en ${origen}, que no trae ${una ? "esa fila" : "esas filas"}: ${h.sinFuente.join(", ")}. Si no hay dato, deja la celda vacía y dilo.`);
    }
  }
  return lineas;
}
