/** Leer tablas de un libro de Excel: dónde está el encabezado, qué filas son datos y cómo se compara cada valor. */

/** Un valor de celda tal como lo entrega la hoja. */
export type Valor = string | number | boolean | Date | null | undefined;

/** Encabezado comparable: sin tildes, mayúsculas, espacios dobles ni saltos de línea. */
export function claveEncabezado(texto: Valor): string {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * El valor como sale en el anexo. Un entero largo (un código DANE de 12
 * cifras) se pasa a texto: como número, Excel lo muestra en notación
 * científica y pierde las últimas cifras al editarlo.
 */
export function valorAnexo(v: Valor): string | number | Date | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isInteger(v) && Math.abs(v) >= 1e10 ? String(v) : v;
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (v instanceof Date) return v;
  const t = v.trim();
  return t === "" ? null : t;
}

/** Valor para unir filas de dos hojas: el mismo código escrito como número o como texto coincide. */
export function valorClave(v: Valor): string {
  if (typeof v === "number") return String(v);
  return claveEncabezado(v).replace(/\.0+$/, "");
}

export type FormulaHoja = {
  /** Coordenada de la celda, p. ej. "H20". */
  celda: string;
  /** Fórmula de Excel, con o sin "=" al comienzo. */
  formula: string;
};

export type Hoja = {
  nombre: string;
  filas: Valor[][];
  /** Filas vacías que Excel tiene antes de la primera de `filas`, que empieza donde empiezan los datos. */
  filasAntes?: number;
  /** Columnas vacías que Excel tiene antes de la primera columna de `filas`. */
  columnasAntes?: number;
  /** Fórmulas de la hoja, para avisar qué fórmulas no toman celdas de texto. */
  formulas?: readonly FormulaHoja[];
};

/** Hasta qué fila se busca el encabezado de una tabla. */
const MAX_FILA_ENCABEZADO = 40;

/**
 * La hoja y la fila donde está el encabezado con todas las columnas pedidas.
 * Si se nombra la hoja se busca solo ahí. Devuelve las posiciones de cada
 * columna o lo que no se encontró.
 */
export function ubicarTabla(hojas: readonly Hoja[], hoja: string | null, encabezados: readonly string[]) {
  const buscadas = encabezados.map(claveEncabezado);
  const candidatas = hoja ? hojas.filter((h) => claveEncabezado(h.nombre) === claveEncabezado(hoja)) : hojas;
  if (hoja && candidatas.length === 0) return { error: `El libro no tiene la hoja "${hoja}". Hojas: ${hojas.map((h) => h.nombre).join(", ")}.` };

  let mejor: { hoja: string; faltan: string[] } | null = null;
  for (const h of candidatas) {
    for (let i = 0; i < Math.min(h.filas.length, MAX_FILA_ENCABEZADO); i++) {
      const fila = h.filas[i].map(claveEncabezado);
      const posiciones = buscadas.map((b) => fila.indexOf(b));
      const faltan = encabezados.filter((_, k) => posiciones[k] < 0);
      if (faltan.length === 0) return { hoja: h, fila: i, posiciones };
      if (!mejor || faltan.length < mejor.faltan.length) mejor = { hoja: h.nombre, faltan };
    }
  }
  return { error: mejor ? `En la hoja "${mejor.hoja}" no están las columnas ${mejor.faltan.join(", ")}.` : "El libro no tiene filas." };
}

/** Las filas de datos bajo el encabezado, sin las vacías ni las de total. */
export function filasDeDatos(h: Hoja, fila: number, posiciones: readonly number[]) {
  return h.filas
    .slice(fila + 1)
    .filter((f) => {
      const valores = posiciones.map((p) => valorAnexo(f[p]));
      if (valores.every((v) => v === null)) return false;
      return !/^(sub)?total\b/i.test(String(valores.find((v) => v !== null) ?? ""));
    });
}

/** Hasta cuántas columnas se muestran del encabezado de una hoja. */
const MAX_ENCABEZADOS = 40;

/**
 * La posición de la fila que parece el encabezado: la primera con al menos tres
 * celdas de texto, o con dos si ninguna fila de la hoja llena más de dos (un
 * listado de código y cantidad). -1 si no hay.
 */
function posicionEncabezado(h: Hoja) {
  const minimo = h.filas.every((f) => f.filter((c) => valorAnexo(c) !== null).length <= 2) ? 2 : 3;
  return h.filas.slice(0, MAX_FILA_ENCABEZADO).findIndex((f) => f.filter((c) => typeof c === "string" && c.trim()).length >= minimo);
}

const MAX_ENCIMA = 400;

/** Lo escrito encima de la tabla: de qué proyecto es, la versión o si los valores van sin IVA. */
function textoEncima(filas: Hoja["filas"]): string {
  const textos = filas.flatMap((f) => f.flatMap((c) => valorAnexo(c) ?? [])).map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).replace(/\s+/g, " ").trim()));
  const junto = [...new Set(textos.filter(Boolean))].join(" | ");
  return junto.length > MAX_ENCIMA ? `${junto.slice(0, MAX_ENCIMA)}…` : junto;
}

/**
 * Las hojas del libro con la fila que parece su encabezado, en qué fila de
 * Excel está, qué dice encima y cuántas filas tiene debajo. Es lo que Hugo ve
 * para elegir las columnas del anexo con su nombre exacto.
 */
export function encabezadosDelLibro(hojas: readonly Hoja[]) {
  const porHoja = avisosPorHoja(hojas);
  return hojas.map((h) => {
    const i = posicionEncabezado(h);
    const avisos = porHoja.get(h.nombre) ?? [];
    if (i < 0) return { hoja: h.nombre, encabezados: [], filas: h.filas.length, ...(avisos.length && { numerosComoTexto: avisos }) };
    const encabezados = h.filas[i].map((c) => String(c ?? "").trim()).filter(Boolean).slice(0, MAX_ENCABEZADOS);
    const encima = textoEncima(h.filas.slice(0, i));
    return {
      hoja: h.nombre,
      ...(encima && { encimaDeLaTabla: encima }),
      filaEncabezado: (h.filasAntes ?? 0) + i + 1,
      encabezados,
      filas: h.filas.slice(i + 1).filter((f) => f.some((c) => valorAnexo(c) !== null)).length,
      ...(avisos.length && { numerosComoTexto: avisos }),
    };
  });
}

/**
 * Cómo se lee cada hoja con pandas: los argumentos y las columnas tal cual, sin
 * limpiarlas. Muchos libros empiezan en la fila 2 y, sin `header`, pandas toma
 * la fila vacía como encabezado y ninguna columna aparece con su nombre.
 */
export function hojasParaPandas(hojas: readonly Hoja[]) {
  const porHoja = avisosPorHoja(hojas);
  return hojas.map((h) => {
    const i = posicionEncabezado(h);
    const nombre = `sheet_name=${JSON.stringify(h.nombre)}`;
    const avisos = porHoja.get(h.nombre) ?? [];
    if (i < 0) return { leer: `${nombre}, header=None`, columnas: [], ...(avisos.length && { numerosComoTexto: avisos }) };
    const columnas = h.filas[i].filter((c) => c !== null && c !== undefined && c !== "").map(String).slice(0, MAX_ENCABEZADOS);
    return { leer: `${nombre}, header=${(h.filasAntes ?? 0) + i}`, columnas, ...(avisos.length && { numerosComoTexto: avisos }) };
  });
}

/**
 * Una tabla de un libro del expediente como fuente de `armarTabla`: la hoja y
 * la fila de encabezado donde están las columnas pedidas, con todas sus
 * columnas y las filas de datos debajo.
 */
export function fuenteDeLibro(hojas: readonly Hoja[], hoja: string | null, encabezados: readonly string[]): { columnas: string[]; filas: Valor[][] } | { error: string } {
  const ubicada = ubicarTabla(hojas, hoja, encabezados);
  if (!ubicada.hoja) return { error: ubicada.error ?? "No se encontró la tabla." };
  const columnas = ubicada.hoja.filas[ubicada.fila].map((c) => String(c ?? "").trim());
  // Se miran todas las columnas para descartar las filas vacías y las de total.
  const todas = columnas.map((_, i) => i);
  const filas = filasDeDatos(ubicada.hoja, ubicada.fila, todas).map((f) => todas.map((i) => valorAnexo(f[i])));
  return { columnas, filas };
}

/** El mismo código escrito como número, con guiones o sin los ceros de adelante, que Excel quita. */
export const codigoComparable = (v: Valor) => claveEncabezado(v).replace(/\.0+$/, "").replace(/[\s.\-_/]/g, "").replace(/^0+/, "");

/* -------------------------------------------------------------------------- */
/*                    Números escritos como texto en Excel                    */
/* -------------------------------------------------------------------------- */

/** Tope de celdas revisadas por libro: si se supera, se avisa que quedó parcial. */
export const MAX_CELDAS_LECTURA = 250_000;
/** Máximo de líneas de aviso por hoja (además de la línea de conversión en pandas). */
const MAX_AVISOS_HOJA = 6;

type TipoTexto =
  | "miles_varios"
  | "miles_uno"
  | "miles_coma_varios"
  | "miles_coma_uno"
  | "decimal_coma"
  | "porcentaje"
  | "moneda"
  | "decimal_punto"
  | "entero";
type TextoNumerico = { tipo: TipoTexto; crudo: string; cuerpo: string; conMoneda: boolean; conSeparadorEspecial: boolean };
type RangoRef = { hoja: string; colInicio: number; colFin: number; filaInicio: number; filaFin: number };

const PRIORIDAD: Record<TipoTexto, number> = {
  miles_varios: 0, miles_uno: 1, miles_coma_varios: 2, miles_coma_uno: 3, porcentaje: 4, decimal_coma: 5, moneda: 6, decimal_punto: 7, entero: 8,
};
const MONEDA = /^(?:(-)\s*)?(?:(?:COP|\$)\s*)?(?:(-)\s*)?(.+?)(?:\s*COP)?$/i;
const TOKENS_CODIGO = new Set([
  "dane", "bpin", "nit", "unspsc", "divipola", "chip", "secop", "rut", "codigo", "codigos", "cod",
  "item", "items", "numeral", "numeracion", "capitulo", "capitulos", "subcapitulo", "id", "identificacion",
  "radicado", "telefono", "celular", "cedula", "documento", "doc", "identidad", "cc", "ti", "ce", "pasaporte",
  "placa", "consecutivo", "version", "latitud", "longitud", "coordenada", "coordenadas", "grados", "grado",
  "anio", "ano", "vigencia", "cuando", "ref", "referencia", "nro", "folio", "fecha", "mes", "periodo", "hora",
  "semana", "semanas", "trimestre", "semestre", "piso", "aula", "aulas", "apartamento", "apto", "salon",
  "bloque", "torre", "oficina", "local", "lote", "estrato", "contrato", "contratos", "convenio", "orden",
  "acta", "actas", "poliza", "polizas", "articulo", "ley", "decreto", "resolucion", "pantalla", "pulgadas",
  "talla", "calibre", "serie", "modelo", "ficha", "registro", "expediente", "comprobante", "factura", "recibo",
]);
const ORDINALES = new Set(["no", "n", "n o", "no matriz", "no item", "no orden", "no contrato", "no radicado", "numero", "matricula inmobiliaria"]);
const TOKENS_MEDIDA = new Set([
  "area", "superficie", "longitud", "largo", "ancho", "alto", "altura", "profundidad", "distancia",
  "grado", "grados", "porcentaje", "peso", "masa", "volumen", "densidad", "tasa", "velocidad",
  "temperatura", "hora", "horas", "decimal", "decimales", "m2", "m3", "km", "kg", "cm", "mm",
  "metro", "metros", "hectarea", "hectareas", "avance", "participacion", "proporcion", "indice", "x", "y",
]);
const TOKENS_PORCENTAJE = new Set(["porcentaje", "avance", "participacion", "tasa", "proporcion"]);
const FUNCIONES = new Set([
  "SUM", "SUMA", "SUMIF", "SUMAR.SI", "SUMIFS", "SUMAR.SI.CONJUNTO", "SUMPRODUCT", "SUMAPRODUCTO",
  "SUBTOTAL", "SUBTOTALES", "AVERAGE", "PROMEDIO", "AVERAGEIF", "PROMEDIO.SI", "AVERAGEIFS", "PROMEDIO.SI.CONJUNTO",
]);

/** En Excel los nombres de hoja no distinguen mayúsculas, pero sí conservan las tildes. */
const nombreHoja = (s: string) => s.trim().toLowerCase();
const tokens = (s: string) => claveEncabezado(s).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const esCodigo = (s: string) => { const ts = tokens(s); return ts.length > 0 && (ORDINALES.has(ts.join(" ")) || ts.some((t) => TOKENS_CODIGO.has(t))); };
const esMedida = (s: string) => s.includes("%") || s.includes("²") || s.includes("³") || tokens(s).some((t) => TOKENS_MEDIDA.has(t));
const esPorcentaje = (s: string) => s.includes("%") || tokens(s).some((t) => TOKENS_PORCENTAJE.has(t));

function clasificarTexto(texto: string): TextoNumerico | null {
  const crudo = texto.trim();
  if (!crudo || crudo.startsWith("=")) return null;
  if (/^-?\d+(?:[.,]\d+)?\s*%$/.test(crudo)) return { tipo: "porcentaje", crudo, cuerpo: crudo.replace(/\s*%$/, ""), conMoneda: false, conSeparadorEspecial: false };
  const conParentesis = /^\([^()]+\)$/.test(crudo);
  const sinPar = conParentesis ? crudo.slice(1, -1).trim() : crudo;
  const conMoneda = sinPar.includes("$") || /\bCOP\b/i.test(sinPar);
  const m = MONEDA.exec(sinPar);
  if (!m) return null;
  const signo = conParentesis || m[1] || m[2] ? "-" : "";
  const bruto = m[3].trim();
  const cuerpo = signo + bruto;
  if (/^-?[1-9]\d{0,2}(?:[\u00a0\u202f '.]\d{3})+(?:,\d+)?$/.test(cuerpo) && /[\u00a0\u202f ']/.test(cuerpo)) {
    return { tipo: "miles_varios", crudo, cuerpo: cuerpo.replace(/[\u00a0\u202f ']/g, "."), conMoneda, conSeparadorEspecial: true };
  }
  if (/^-?[1-9]\d{0,2}(?:\.\d{3}){2,}(?:,\d+)?$|^-?[1-9]\d{0,2}\.\d{3},\d+$/.test(cuerpo)) return { tipo: "miles_varios", crudo, cuerpo, conMoneda, conSeparadorEspecial: conParentesis };
  if (/^-?[1-9]\d{0,2}\.\d{3}$/.test(cuerpo)) return { tipo: "miles_uno", crudo, cuerpo, conMoneda, conSeparadorEspecial: conParentesis };
  if (/^-?[1-9]\d{0,2}(?:,\d{3}){2,}(?:\.\d+)?$|^-?[1-9]\d{0,2}(?:,\d{3})+\.\d+$/.test(cuerpo)) return { tipo: "miles_coma_varios", crudo, cuerpo, conMoneda, conSeparadorEspecial: conParentesis };
  if (/^-?[1-9]\d{0,2},\d{3}$/.test(cuerpo)) return { tipo: "miles_coma_uno", crudo, cuerpo, conMoneda, conSeparadorEspecial: conParentesis };
  if (/^-?\d+,\d+$/.test(cuerpo)) return { tipo: "decimal_coma", crudo, cuerpo, conMoneda, conSeparadorEspecial: conParentesis };
  if (/^-?(?:0|[1-9]\d{0,8})$/.test(cuerpo)) return { tipo: conMoneda ? "moneda" : "entero", crudo, cuerpo, conMoneda, conSeparadorEspecial: conParentesis };
  if (/^-?\d+\.\d+$/.test(cuerpo)) return { tipo: conMoneda ? "moneda" : "decimal_punto", crudo, cuerpo, conMoneda, conSeparadorEspecial: conParentesis };
  return null;
}

function letraColumna(i: number): string {
  let letras = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) letras = String.fromCharCode(65 + ((n - 1) % 26)) + letras;
  return letras;
}

function colDeLetras(letras: string): number {
  let col = 0;
  for (const ch of letras.toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
  return col - 1;
}

function parsearCelda(coord: string): { col: number; fila: number } | null {
  const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(coord.trim());
  return m ? { col: colDeLetras(m[1]), fila: Number(m[2]) } : null;
}

function partirArgs(texto: string): string[] {
  const partes: string[] = [];
  let nivel = 0, comillas = false, inicio = 0;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (ch === '"') comillas = !comillas;
    else if (!comillas) {
      if (ch === "(") nivel++;
      else if (ch === ")") nivel--;
      else if (ch === "," && nivel === 0) { partes.push(texto.slice(inicio, i).trim()); inicio = i + 1; }
    }
  }
  partes.push(texto.slice(inicio).trim());
  return partes.filter(Boolean);
}

function parsearRango(arg: string, hojaActual: string): RangoRef | null {
  const prefijo = /^(?:(?:'((?:[^']|'')+)'|([^!'[\]()+*/=<>,\s]+))!)?/;
  const mCelda = new RegExp(`${prefijo.source}(\\$?[A-Z]+\\$?\\d+)(?::(\\$?[A-Z]+\\$?\\d+))?$`, "i").exec(arg.trim());
  if (mCelda) {
    const a = parsearCelda(mCelda[3]);
    const b = mCelda[4] ? parsearCelda(mCelda[4]) : a;
    if (!a || !b) return null;
    return {
      hoja: mCelda[1] ? mCelda[1].replaceAll("''", "'") : (mCelda[2] ?? hojaActual),
      colInicio: Math.min(a.col, b.col), colFin: Math.max(a.col, b.col),
      filaInicio: Math.min(a.fila, b.fila), filaFin: Math.max(a.fila, b.fila),
    };
  }
  // Columna completa como `B:B` o `'Hoja 1'!$B:$C`.
  const mCol = new RegExp(`${prefijo.source}\\$?([A-Z]+):\\$?([A-Z]+)$`, "i").exec(arg.trim());
  if (!mCol) return null;
  const c1 = colDeLetras(mCol[3]);
  const c2 = colDeLetras(mCol[4]);
  return {
    hoja: mCol[1] ? mCol[1].replaceAll("''", "'") : (mCol[2] ?? hojaActual),
    colInicio: Math.min(c1, c2), colFin: Math.max(c1, c2),
    filaInicio: 1, filaFin: Number.MAX_SAFE_INTEGER,
  };
}

function rangosAgregacion(formula: string, hojaActual: string): RangoRef[] {
  const limpia = formula.trim().replace(/^=/, "").trim();
  const rangos: RangoRef[] = [];
  const patron = /\b([A-ZÑ][A-Z0-9._Ñ]*)\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = patron.exec(limpia))) {
    const fn = m[1].toUpperCase();
    if (!FUNCIONES.has(fn)) continue;
    let nivel = 1, comillas = false, fin = m.index + m[0].length;
    for (; fin < limpia.length && nivel > 0; fin++) {
      if (limpia[fin] === '"') comillas = !comillas;
      else if (!comillas) nivel += limpia[fin] === "(" ? 1 : limpia[fin] === ")" ? -1 : 0;
    }
    if (nivel !== 0) continue;
    const args = partirArgs(limpia.slice(m.index + m[0].length, fin - 1));
    const refs = fn.startsWith("SUBTOTAL")
      ? ([1, 9, 101, 109].includes(Number(args[0])) ? args.slice(1) : [])
      : fn.endsWith("IF") || fn.endsWith(".SI")
        ? (args.length >= 3 ? [args[2]] : args.slice(0, 1))
        : fn.endsWith("IFS") || fn.endsWith(".CONJUNTO") ? args.slice(0, 1) : args;
    for (const r of refs) { const p = parsearRango(r, hojaActual); if (p) rangos.push(p); }
  }
  return rangos;
}

function describirLectura(
  ej: TextoNumerico,
  { hayDecimales, medida, porcentaje, mixto }: { hayDecimales: boolean; medida: boolean; porcentaje: boolean; mixto: boolean },
): { desc: string; dudoso: boolean } {
  if (mixto) {
    return { desc: "mezcla formatos de miles y decimales, comprueba cómo se lee antes de convertir (sin receta automática)", dudoso: true };
  }
  const entero = ej.cuerpo.replace(/[.,]/g, "");
  const decimal = ej.cuerpo.replace(",", ".");
  if (ej.tipo === "miles_varios") {
    return {
      desc: ej.cuerpo.includes(",")
        ? `en Colombia el punto es separador de miles y la coma es decimal (equivale a ${ej.cuerpo.replaceAll(".", "").replace(",", ".")})`
        : `en Colombia el punto es separador de miles (equivale a ${entero})`,
      dudoso: false,
    };
  }
  if (ej.tipo === "miles_uno") {
    if (hayDecimales || medida) {
      return { desc: `comprueba si el punto es de miles (${entero}) o decimal (${decimal}), sin receta automática hasta comprobarlo`, dudoso: true };
    }
    return { desc: `en Colombia el punto es separador de miles (equivale a ${entero})`, dudoso: false };
  }
  if (ej.tipo === "miles_coma_uno") {
    return { desc: `comprueba si la coma es de miles (${entero}) o decimal (${decimal}), sin receta automática hasta comprobarlo`, dudoso: true };
  }
  if (ej.tipo === "miles_coma_varios") return { desc: `usa coma como separador de miles (equivale a ${ej.cuerpo.replaceAll(",", "")})`, dudoso: false };
  if (ej.tipo === "porcentaje") return { desc: "es un porcentaje escrito como texto, comprueba la escala frente al resto de la columna (sin receta automática)", dudoso: true };
  if (ej.tipo === "decimal_coma") {
    return porcentaje && hayDecimales
      ? { desc: `en Colombia la coma es decimal, comprueba la escala (${decimal} o ${Number(decimal) / 100}), sin receta automática hasta comprobarlo`, dudoso: true }
      : { desc: `en Colombia la coma es separador decimal (equivale a ${decimal})`, dudoso: false };
  }
  if (ej.tipo === "moneda") return { desc: "trae símbolo de moneda escrito como texto", dudoso: false };
  if (ej.tipo === "decimal_punto") return { desc: `usa punto como separador decimal (equivale a ${decimal})`, dudoso: false };
  return { desc: "son números escritos como texto", dudoso: false };
}

function esFilaResumen(fila: readonly Valor[]): boolean {
  const primera = fila.find((c) => typeof c === "string" && c.trim());
  return typeof primera === "string" && /^(?:sub\s*total\b|gran\s+total\b|total(?:es)?(?:\s+(?:general|final|proyecto|nacional|municipio|sedes|global))?\s*:?$)/i.test(claveEncabezado(primera));
}

function formulasSobre(
  formulas: readonly { hoja: string; celda: string; rangos: RangoRef[] }[],
  hoja: string,
  colExcel: number,
  filasConTexto: ReadonlySet<number>,
): string[] {
  const clave = nombreHoja(hoja);
  const afectadas: string[] = [];
  for (const f of formulas) {
    const toca = f.rangos.some(
      (r) => nombreHoja(r.hoja) === clave && colExcel >= r.colInicio && colExcel <= r.colFin && [...filasConTexto].some((fila) => fila >= r.filaInicio && fila <= r.filaFin),
    );
    if (toca) afectadas.push(f.hoja === hoja ? f.celda : `${f.hoja}!${f.celda}`);
  }
  return afectadas;
}

function textoFormulas(afectadas: readonly string[], singularTexto: boolean): string {
  if (!afectadas.length) return "";
  const listadas = afectadas.slice(0, 8).join(", ") + (afectadas.length > 8 ? ` y ${afectadas.length - 8} más` : "");
  const verbo = afectadas.length === 1 ? "La fórmula" : "Las fórmulas";
  const accion = afectadas.length === 1 ? "usa esta columna y no toma" : "usan esta columna y no toman";
  return ` ${verbo} ${listadas} ${accion} ${singularTexto ? "ese texto" : "esos textos"}.`;
}

type ModoPandas =
  | "ninguno"
  | "miles_punto"
  | "moneda_colombia"
  | "coma_decimal"
  | "moneda_coma_decimal"
  | "miles_coma"
  | "punto_decimal"
  | "moneda_punto";

type AvisoColumna = {
  nombreCol: string;
  encabezado: string;
  indiceCol: number;
  texto: string;
  claveGrupo: string;
  afectaFormula: boolean;
  formulas: string[];
  ejemplo: string;
  desc: string;
  modoPandas: ModoPandas;
};

const EXPRESION_PANDAS: Record<Exclude<ModoPandas, "ninguno">, { expr: string; nota: string }> = {
  miles_punto: {
    expr: "float(v.replace('.','').replace(',','.').strip())",
    nota: "No uses pd.to_numeric (lee 1.204 como 1.204 en vez de 1204) ni .str.replace.",
  },
  moneda_colombia: {
    expr: "float(v.replace('$','').replace('COP','').replace('\\xa0','').replace('\\u202f','').replace(\"'\",'').replace(' ','').replace('.','').replace(',','.'))",
    nota: "No uses pd.to_numeric (lee 1.204 como 1.204 en vez de 1204) ni .str.replace.",
  },
  coma_decimal: {
    expr: "float(v.replace(',','.').strip())",
    nota: "No uses pd.to_numeric ni .str.replace.",
  },
  moneda_coma_decimal: {
    expr: "float(v.replace('$','').replace('COP','').replace('\\xa0','').replace(',','.').strip())",
    nota: "No uses pd.to_numeric ni .str.replace.",
  },
  miles_coma: {
    expr: "float(v.replace('$','').replace('COP','').replace(',','').strip())",
    nota: "No uses pd.to_numeric ni .str.replace.",
  },
  punto_decimal: {
    expr: "float(v.strip())",
    nota: "No quites el punto decimal ni uses .str.replace.",
  },
  moneda_punto: {
    expr: "float(v.replace('$','').replace('COP','').replace('\\xa0','').strip())",
    nota: "No quites el punto decimal ni uses .str.replace.",
  },
};

function lineasPandas(entradas: readonly AvisoColumna[]): string[] {
  const porModo = new Map<Exclude<ModoPandas, "ninguno">, AvisoColumna[]>();
  for (const e of entradas) {
    if (e.modoPandas === "ninguno") continue;
    const lista = porModo.get(e.modoPandas);
    if (lista) lista.push(e);
    else porModo.set(e.modoPandas, [e]);
  }
  const salidas: string[] = [];
  for (const [modo, cols] of porModo) {
    const { expr, nota } = EXPRESION_PANDAS[modo];
    if (cols.length === 1) {
      const col = cols[0];
      const ref = col.encabezado ? `d[${JSON.stringify(col.encabezado)}]` : `d.iloc[:, ${col.indiceCol}]`;
      const etiqueta = col.encabezado ? JSON.stringify(col.encabezado) : col.nombreCol;
      salidas.push(`Para convertir en pandas solo los textos de ${etiqueta} sin borrar los números: ${ref} = ${ref}.map(lambda v: ${expr} if isinstance(v, str) else v). ${nota}`);
    } else {
      const conNombre = cols.every((c) => Boolean(c.encabezado));
      const etiquetas = cols.slice(0, 4).map((c) => (c.encabezado ? JSON.stringify(c.encabezado) : c.nombreCol)).join(", ")
        + (cols.length > 4 ? ` y ${cols.length - 4} más` : "");
      const destino = conNombre && cols.length <= 4
        ? `para cada c en [${cols.map((c) => JSON.stringify(c.encabezado)).join(", ")}], d[c] = d[c].map(lambda v: ${expr} if isinstance(v, str) else v)`
        : `en cada una de esas columnas c, d[c] = d[c].map(lambda v: ${expr} if isinstance(v, str) else v)`;
      salidas.push(`Para convertir en pandas solo los textos de ${etiquetas} sin borrar los números: ${destino}. ${nota}`);
    }
  }
  return salidas;
}

function resumirAvisos(entradas: readonly AvisoColumna[]): string[] {
  if (!entradas.length) return [];
  // Prioriza siempre las columnas que afectan fórmulas.
  const ordenadas = [...entradas].sort((a, b) => Number(b.afectaFormula) - Number(a.afectaFormula));
  const lineas: string[] = [];

  if (ordenadas.length <= MAX_AVISOS_HOJA) {
    for (const e of ordenadas) lineas.push(e.texto);
  } else {
    // Agrupa columnas repetidas con la misma lectura (p. ej. 60 columnas iguales) para no inundar el contexto.
    const grupos = new Map<string, AvisoColumna[]>();
    for (const e of ordenadas) {
      const lista = grupos.get(e.claveGrupo);
      if (lista) lista.push(e);
      else grupos.set(e.claveGrupo, [e]);
    }
    const items = [...grupos.values()];
    for (const g of items.slice(0, MAX_AVISOS_HOJA)) {
      if (g.length === 1) {
        lineas.push(g[0].texto);
        continue;
      }
      const muestra = g.slice(0, 4).map((e) => e.nombreCol).join(", ") + (g.length > 4 ? ` y ${g.length - 4} más` : "");
      const formulas = [...new Set(g.flatMap((e) => e.formulas))];
      const refFormulas = formulas.length
        ? ` Fórmulas afectadas: ${formulas.slice(0, 6).join(", ")}${formulas.length > 6 ? ` y ${formulas.length - 6} más` : ""}.`
        : "";
      lineas.push(`${g.length} columnas (${muestra}) tienen números como texto (ejemplo "${g[0].ejemplo}"), ${g[0].desc}.${refFormulas}`);
    }
    if (items.length > MAX_AVISOS_HOJA) {
      const resto = items.slice(MAX_AVISOS_HOJA).reduce((t, g) => t + g.length, 0);
      lineas.push(`Y ${resto} columnas más con números escritos como texto en esta hoja.`);
    }
  }
  for (const ayuda of lineasPandas(ordenadas)) lineas.push(ayuda);
  return lineas;
}

function avisosPorHoja(hojas: readonly Hoja[], limiteCeldas = MAX_CELDAS_LECTURA): Map<string, string[]> {
  const formulasLibro = hojas.flatMap((h) =>
    (h.formulas ?? []).map((f) => ({ hoja: h.nombre, celda: f.celda.toUpperCase(), rangos: rangosAgregacion(f.formula, h.nombre) })).filter((f) => f.rangos.length > 0),
  );
  const formulasPorHoja = new Map(hojas.map((h) => [h.nombre, new Set((h.formulas ?? []).map((f) => f.celda.toUpperCase()))]));
  const resultado = new Map<string, string[]>();
  let celdasRevisadas = 0;

  for (const h of hojas) {
    const pos = posicionEncabezado(h);
    const filasAntes = h.filasAntes ?? 0;
    const columnasAntes = h.columnasAntes ?? 0;
    const celdasFormula = formulasPorHoja.get(h.nombre) ?? new Set<string>();
    const maxCols = h.filas.reduce((m, f) => Math.max(m, f.length), 0);
    const entradas: AvisoColumna[] = [];
    let parcial = false;

    for (let c = 0; c < maxCols; c++) {
      const colExcel = columnasAntes + c;
      const letra = letraColumna(colExcel);
      const encabezado = pos >= 0 ? String(h.filas[pos]?.[c] ?? "").trim() : "";
      const claveEnc = claveEncabezado(encabezado);
      const nums: number[] = [];
      const txts = new Map<number, TextoNumerico>();
      const otrosConDigitos = new Map<number, string>();
      let otrosTotal = 0;
      let jerarquico = false;

      for (let i = pos + 1; i < h.filas.length; i++) {
        if (++celdasRevisadas > limiteCeldas) { parcial = true; break; }
        const fila = h.filas[i];
        if (!fila || esFilaResumen(fila)) continue;
        const filaExcel = filasAntes + i + 1;
        if (celdasFormula.has(`${letra}${filaExcel}`)) continue;
        const v = fila[c];
        if (v === null || v === undefined || v === "" || typeof v === "boolean" || v instanceof Date) continue;
        if (typeof v === "number") { if (Number.isFinite(v)) nums.push(v); continue; }
        const s = String(v).trim();
        if (!s || s.startsWith("=")) continue;
        const cl = clasificarTexto(s);
        if (cl) {
          txts.set(filaExcel, cl);
        } else {
          if (/^\d+(?:\.\d+){2,}$/.test(s)) jerarquico = true;
          otrosTotal++;
          // Solo cuenta textos con dígitos (p. ej. "40 rollos"), no marcadores como "No cotizado", "N/A" o un encabezado repetido.
          if (/\d/.test(s) && claveEncabezado(s) !== claveEnc) otrosConDigitos.set(filaExcel, s);
        }
      }
      if (parcial) break;

      const nombreCol = encabezado ? `${encabezado} (${letra})` : `columna ${letra}`;
      const afectadasTxt = txts.size ? formulasSobre(formulasLibro, h.nombre, colExcel, new Set(txts.keys())) : [];
      const afectadasOtros = otrosConDigitos.size && nums.length + txts.size > 0 ? formulasSobre(formulasLibro, h.nombre, colExcel, new Set(otrosConDigitos.keys())) : [];

      // Texto con cifras no numérico (como "40 rollos") dentro de una columna que una fórmula agrega.
      if (afectadasOtros.length && !txts.size) {
        const ejemplo = [...otrosConDigitos.values()][0];
        const cant = otrosConDigitos.size === 1 ? "1 celda tiene texto que no es número" : `${otrosConDigitos.size} celdas tienen texto que no es número`;
        entradas.push({
          nombreCol,
          encabezado,
          indiceCol: c,
          texto: `Columna ${nombreCol}: ${cant} (ejemplo "${ejemplo}").${textoFormulas(afectadasOtros, otrosConDigitos.size === 1)}`,
          claveGrupo: `otro|${afectadasOtros.length > 0}`,
          afectaFormula: true,
          formulas: afectadasOtros,
          ejemplo,
          desc: "tienen texto con cifras que las fórmulas no toman",
          modoPandas: "ninguno",
        });
        continue;
      }

      // Código DANE que mezcla texto y número (o trae puntos como "063.001.000.101"): rompe cruces en pandas.
      if (!afectadasTxt.length && esCodigo(encabezado)) {
        const esDane = tokens(encabezado).includes("dane");
        const textosCodigo = txts.size + otrosConDigitos.size;
        if (esDane && nums.length > 0 && textosCodigo > 0) {
          const ej = txts.size ? [...txts.values()][0].crudo : [...otrosConDigitos.values()][0];
          entradas.push({
            nombreCol,
            encabezado,
            indiceCol: c,
            texto: `Columna ${nombreCol}: mezcla ${textosCodigo} códigos como texto y ${nums.length} como número (ejemplo "${ej}"), convierte toda la columna a texto sin puntos ni .0 antes de cruzar.`,
            claveGrupo: "dane_mezcla",
            afectaFormula: false,
            formulas: [],
            ejemplo: ej,
            desc: "mezcla códigos como texto y como número",
            modoPandas: "ninguno",
          });
        }
        continue;
      }
      if (jerarquico || !txts.size) continue;

      const total = nums.length + txts.size + otrosTotal;
      if (!afectadasTxt.length && nums.length + txts.size < 0.6 * total) continue;

      const lista = [...txts.values()];
      const fuertes = lista.some((t) => t.tipo === "miles_varios" || t.tipo === "miles_coma_varios" || t.tipo === "decimal_coma" || t.tipo === "moneda" || t.tipo === "porcentaje");
      const mezcla = nums.length > 0 && txts.size > 0;
      if (!afectadasTxt.length && !fuertes) {
        // Ítems 1.1, 2.10 mezclados con enteros 1..50 sin encabezado de código.
        const parecenItems = mezcla && lista.every((t) => t.tipo === "decimal_punto" && /^\d+\.\d{1,2}$/.test(t.crudo)) && nums.every((n) => Number.isInteger(n) && n > 0 && n <= 50);
        if (parecenItems) continue;
        // Años sueltos (2024, 2025, 2026) no sumados por ninguna fórmula.
        const parecenAnos = lista.every((t) => t.tipo === "entero" && Number(t.cuerpo) >= 1900 && Number(t.cuerpo) <= 2100)
          && nums.every((n) => Number.isInteger(n) && n >= 1900 && n <= 2100);
        if (parecenAnos) continue;
      }
      // Avisa si una fórmula la usa, si mezcla texto y número, o si toda la columna trae números como texto (al menos 2 filas).
      const todaTexto = nums.length === 0 && txts.size >= 2;
      if (!(afectadasTxt.length || mezcla || todaTexto || (fuertes && total >= 2))) continue;

      const ejemplo = lista.reduce((a, b) => (PRIORIDAD[b.tipo] < PRIORIDAD[a.tipo] ? b : a));
      const hayDecimales = nums.some((n) => !Number.isInteger(n));
      const medida = esMedida(encabezado);
      const usaPuntoMiles = lista.some((t) => t.tipo === "miles_varios" || (t.tipo === "miles_uno" && !(hayDecimales || medida)));
      const usaPuntoDecimal = lista.some((t) => t.tipo === "decimal_punto" || (t.tipo === "moneda" && t.cuerpo.includes(".")));
      const usaComaMiles = lista.some((t) => t.tipo === "miles_coma_varios" || t.tipo === "miles_coma_uno");
      const usaComaDecimal = lista.some((t) => t.tipo === "decimal_coma" || (t.tipo === "miles_varios" && t.cuerpo.includes(",")));
      const mixto = (usaPuntoMiles && usaPuntoDecimal) || (usaComaMiles && usaComaDecimal) || (usaPuntoMiles && usaComaMiles);
      const conParentesis = lista.some((t) => /^\([^()]+\)$/.test(t.crudo));
      const { desc, dudoso } = describirLectura(ejemplo, { hayDecimales, medida, porcentaje: esPorcentaje(encabezado), mixto });
      const conMoneda = lista.some((t) => t.conMoneda || t.conSeparadorEspecial);
      const modoPandas: ModoPandas = dudoso || conParentesis
        ? "ninguno"
        : usaPuntoMiles
          ? (conMoneda ? "moneda_colombia" : "miles_punto")
          : usaComaMiles
            ? "miles_coma"
            : usaComaDecimal
              ? (conMoneda ? "moneda_coma_decimal" : "coma_decimal")
              : (conMoneda ? "moneda_punto" : "punto_decimal");
      entradas.push({
        nombreCol,
        encabezado,
        indiceCol: c,
        texto: `Columna ${nombreCol}: ${txts.size} de ${nums.length + txts.size} números están como texto (ejemplo "${ejemplo.crudo}"), ${desc}.${textoFormulas(afectadasTxt, txts.size === 1)}`,
        claveGrupo: `${ejemplo.tipo}|${dudoso}|${afectadasTxt.length > 0}`,
        afectaFormula: afectadasTxt.length > 0,
        formulas: afectadasTxt,
        ejemplo: ejemplo.crudo,
        desc,
        modoPandas,
      });
    }

    const avisos = resumirAvisos(entradas);
    if (parcial) avisos.push(`No se revisó toda la hoja porque supera el límite de ${limiteCeldas.toLocaleString("es-CO")} celdas.`);
    if (avisos.length) resultado.set(h.nombre, avisos);
    if (parcial) break;
  }
  return resultado;
}

/** Avisos de columnas con números escritos como texto en el libro, con su hoja. */
export function avisosNumerosComoTexto(hojas: readonly Hoja[], limiteCeldas = MAX_CELDAS_LECTURA): string[] {
  const resultado: string[] = [];
  for (const [hoja, avisos] of avisosPorHoja(hojas, limiteCeldas)) {
    for (const aviso of avisos) resultado.push(`Hoja ${hoja}, ${aviso}`);
  }
  return resultado;
}
