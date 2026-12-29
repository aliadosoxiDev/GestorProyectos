import type { ColumnaAnexo, FuenteAnexo } from "@/db/schema";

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
function valorClave(v: Valor): string {
  if (typeof v === "number") return String(v);
  return claveEncabezado(v).replace(/\.0+$/, "");
}

export type Hoja = { nombre: string; filas: Valor[][] };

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

export type TablaAnexo = { titulo: string; columnas: string[]; filas: (string | number | Date | null)[][]; avisos: string[] };

/** Las filas de datos bajo el encabezado, sin las vacías ni las de total. */
function filasDeDatos(h: Hoja, fila: number, posiciones: readonly number[]) {
  return h.filas
    .slice(fila + 1)
    .filter((f) => {
      const valores = posiciones.map((p) => valorAnexo(f[p]));
      if (valores.every((v) => v === null)) return false;
      return !/^(sub)?total\b/i.test(String(valores.find((v) => v !== null) ?? ""));
    });
}

const columnasDe = (cols: readonly ColumnaAnexo[]) => cols.map((c) => c.origen);

const TITULO_SEDE = "Código DANE sede";
const ES_CODIGO_DE_SEDE = /^(codigo )?dane( de( la)?)? sede( educativa)?$/;

/**
 * El código de la sede siempre se titula igual, porque los documentos lo
 * buscan por ese nombre: "Código DANE de la sede" es el mismo. En una matriz
 * con CODIGO_DANE y DANE_ANTERIOR (`dosCodigos`), el de la sede es
 * DANE_ANTERIOR, tenga el título que tenga, y el otro es el de la institución.
 */
export function conTitulosDeCodigo(columnas: readonly ColumnaAnexo[], dosCodigos: boolean): ColumnaAnexo[] {
  const haySede = columnas.some((c) => claveEncabezado(c.origen) === "dane_anterior");
  return columnas.map((c) => {
    const origen = claveEncabezado(c.origen);
    if (dosCodigos && haySede && origen === "dane_anterior") return { ...c, titulo: TITULO_SEDE };
    if (!ES_CODIGO_DE_SEDE.test(claveEncabezado(c.titulo))) return c;
    if (dosCodigos && haySede && origen === "codigo_dane") return { ...c, titulo: "Código DANE institución" };
    return { ...c, titulo: TITULO_SEDE };
  });
}

const MAX_VALORES_EN_ERROR = 20;

type Celda = string | number | Date | null;

/** Los valores de una columna, comparables. Vacío se escribe "(vacío)", como en las tablas de los documentos. */
const valorDeFiltro = (v: Valor) => valorClave(v) || claveEncabezado("(vacío)");

/**
 * Deja solo las filas pedidas. Un valor que no está en la columna es un error
 * y no un filtro vacío: si no, sobrarían o faltarían sedes sin que nadie lo note.
 */
function filtrarFilas<F>(filas: readonly F[], filtros: readonly { columna: string; valores: readonly string[]; de: (f: F) => Celda }[]): F[] | { error: string } {
  let quedan = [...filas];
  for (const { columna, valores, de } of filtros) {
    const hay = new Map(filas.map((f) => [valorDeFiltro(de(f)), String(de(f) ?? "(vacío)")]));
    const faltan = valores.filter((v) => !hay.has(valorDeFiltro(v)));
    if (!valores.length || faltan.length) {
      const muestra = [...hay.values()].slice(0, MAX_VALORES_EN_ERROR).join(" | ");
      return { error: `El filtro por "${columna}" ${valores.length ? `pide valores que no están: ${faltan.slice(0, MAX_VALORES_EN_ERROR).join(" | ")}` : "no trae valores"}. La columna tiene: ${muestra}${hay.size > MAX_VALORES_EN_ERROR ? ` y ${hay.size - MAX_VALORES_EN_ERROR} más` : ""}.` };
    }
    const pedidos = new Set(valores.map(valorDeFiltro));
    quedan = quedan.filter((f) => pedidos.has(valorDeFiltro(de(f))));
  }
  return quedan.length ? quedan : { error: "Ninguna fila cumple todos los filtros del anexo." };
}

/** La columna que nombra un filtro, por su encabezado en la hoja o su título en el anexo. */
const columnaDelFiltro = (columnas: readonly ColumnaAnexo[], nombre: string) => {
  const k = claveEncabezado(nombre);
  const porOrigen = columnas.findIndex((c) => claveEncabezado(c.origen) === k);
  return porOrigen >= 0 ? porOrigen : columnas.findIndex((c) => claveEncabezado(c.titulo) === k);
};

const MAX_VALORES_EN_TEXTO = 6;

/** Qué filas entraron al anexo, en palabras. Undefined si entraron todas. */
export function textoFiltro(fuente: Pick<FuenteAnexo, "filtro" | "columnas" | "complemento">): string | undefined {
  if (!fuente.filtro?.length) return undefined;
  const columnas = [...fuente.columnas, ...(fuente.complemento?.columnas ?? [])];
  return fuente.filtro
    .map(({ columna, valores }) => {
      const titulo = columnas[columnaDelFiltro(columnas, columna)]?.titulo ?? columna;
      return `${titulo}: ${valores.slice(0, MAX_VALORES_EN_TEXTO).join(", ")}${valores.length > MAX_VALORES_EN_TEXTO ? ` y ${valores.length - MAX_VALORES_EN_TEXTO} más` : ""}`;
    })
    .join(". ");
}

/**
 * Arma el anexo: copia las filas de la hoja principal, todas o las del filtro,
 * con las columnas pedidas, les agrega las del complemento por la columna clave y deja al
 * final una columna vacía para la entidad. Lo que no cuadra va en avisos.
 */
export function armarAnexo(pedida: FuenteAnexo, principal: readonly Hoja[], complemento: readonly Hoja[] | null): TablaAnexo | { error: string } {
  let fuente: FuenteAnexo = { ...pedida, columnas: conTitulosDeCodigo(pedida.columnas, false) };
  const comp = fuente.complemento;
  if (comp && (!comp.clave.length || comp.clave.length !== comp.claveComplemento.length)) {
    return { error: "Las claves del cruce deben tener la misma cantidad de columnas y al menos una." };
  }
  const claves = comp ? comp.clave : [];
  const ubicada = ubicarTabla(principal, fuente.hoja, [...columnasDe(fuente.columnas), ...claves]);
  if ("error" in ubicada) return { error: `${fuente.documento}: ${ubicada.error}` };

  const encabezados = ubicada.hoja.filas[ubicada.fila].map(claveEncabezado);
  if (encabezados.includes("dane_anterior") && encabezados.includes("codigo_dane") && encabezados.includes("sede")) {
    fuente = { ...fuente, columnas: conTitulosDeCodigo(pedida.columnas, true) };
    if (!fuente.columnas.some(c => claveEncabezado(c.origen) === "dane_anterior")) {
      return { error: `En esta matriz CODIGO_DANE identifica la institución. Agrega en columnas la de origen DANE_ANTERIOR con el título ${TITULO_SEDE}.` };
    }
    if (comp && !comp.clave.map(claveEncabezado).includes("dane_anterior")) {
      return { error: "En esta matriz CODIGO_DANE identifica la institución. Usa DANE_ANTERIOR en la clave del complemento." };
    }
  }
  const n = fuente.columnas.length;
  const todas = filasDeDatos(ubicada.hoja, ubicada.fila, ubicada.posiciones.slice(0, n));
  const filtros = (pedida.filtro ?? []).map((f) => ({ ...f, propia: Math.max(columnaDelFiltro(fuente.columnas, f.columna), columnaDelFiltro(pedida.columnas, f.columna)) }));
  const delComplemento = filtros.filter((f) => f.propia < 0).map((f) => ({ ...f, i: comp ? columnaDelFiltro(comp.columnas, f.columna) : -1 }));
  const perdido = delComplemento.find((f) => f.i < 0);
  if (perdido) return { error: `El filtro usa "${perdido.columna}", que no es una columna del anexo. Agrégala en columnas.` };
  // Las propias se filtran antes de unir el complemento: así no avisa de filas que no van.
  const datos = filtrarFilas(todas, filtros.filter((f) => f.propia >= 0).map((f) => ({ ...f, de: (fila: Valor[]) => valorAnexo(fila[ubicada.posiciones[f.propia]]) })));
  if ("error" in datos) return datos;
  const avisos: string[] = [];

  let agregar: (f: Valor[]) => (string | number | Date | null)[] = () => [];
  if (comp && complemento) {
    const ubicadaComp = ubicarTabla(complemento, comp.hoja, [...columnasDe(comp.columnas), ...comp.claveComplemento]);
    if ("error" in ubicadaComp) {
      avisos.push(`No se agregaron las columnas de ${comp.documento}: ${ubicadaComp.error}`);
    } else {
      const m = comp.columnas.length;
      const posClave = ubicadaComp.posiciones.slice(m);
      const clave = (f: Valor[], posiciones: number[]) => {
        const partes = posiciones.map(p => valorClave(f[p]));
        return partes.every(Boolean) ? JSON.stringify(partes) : null;
      };
      const indice = new Map<string, Valor[] | null>();
      let incompletas = 0;
      for (const f of filasDeDatos(ubicadaComp.hoja, ubicadaComp.fila, ubicadaComp.posiciones)) {
        const k = clave(f, posClave);
        if (!k) incompletas++;
        else indice.set(k, indice.has(k) ? null : f);
      }
      const posClavePrincipal = ubicada.posiciones.slice(n);
      const vistas = new Set<string>();
      const repetidas = new Set<string>();
      for (const f of datos) {
        const k = clave(f, posClavePrincipal);
        if (!k) incompletas++;
        else if (vistas.has(k) || indice.get(k) === null) repetidas.add(k);
        else vistas.add(k);
      }
      if (incompletas) avisos.push(`${incompletas} filas con clave incompleta. Se excluyeron del cruce.`);
      if (repetidas.size) avisos.push(`${repetidas.size} claves ambiguas. Se excluyeron del cruce.`);
      let sinPareja = 0;
      agregar = (f) => {
        const k = clave(f, posClavePrincipal);
        const par = k && !repetidas.has(k) ? indice.get(k) : null;
        if (!par) sinPareja++;
        return ubicadaComp.posiciones.slice(0, m).map((p) => (par ? valorAnexo(par[p]) : null));
      };
      const filas = datos.map((f) => [...ubicada.posiciones.slice(0, n).map((p) => valorAnexo(f[p])), ...agregar(f)]);
      if (sinPareja > 0) avisos.push(`${sinPareja} filas no tienen pareja en ${comp.documento}: sus columnas quedaron vacías.`);
      const pasan = filtrarFilas(filas, delComplemento.map((f) => ({ ...f, de: (fila) => fila[n + f.i] })));
      return "error" in pasan ? pasan : terminar(fuente, pasan, avisos);
    }
  } else if (comp) {
    avisos.push(`No se encontró en el expediente el libro ${comp.documento}: el anexo va sin sus columnas.`);
  }

  // Sin el libro del complemento, un filtro sobre sus columnas dejaría entrar todas las filas.
  if (delComplemento.length) return { error: `No se pudo filtrar el anexo por ${delComplemento.map((f) => f.columna).join(", ")}. ${avisos.join(" ")}` };
  const filas = datos.map((f) => ubicada.posiciones.slice(0, n).map((p) => valorAnexo(f[p])));
  return terminar({ ...fuente, complemento: null }, filas, avisos);
}

function terminar(fuente: FuenteAnexo, filas: Celda[][], avisos: string[]): TablaAnexo {
  const columnas = ["No.", ...fuente.columnas.map((c) => c.titulo), ...(fuente.complemento?.columnas.map((c) => c.titulo) ?? [])];
  const conEntidad = fuente.columnaParaLaEntidad ? [...columnas, fuente.columnaParaLaEntidad] : columnas;
  return {
    titulo: fuente.titulo,
    columnas: conEntidad,
    filas: filas.map((f, i) => [i + 1, ...f, ...(fuente.columnaParaLaEntidad ? [null] : [])]),
    avisos,
  };
}

/** Hasta cuántas columnas se muestran del encabezado de una hoja. */
const MAX_ENCABEZADOS = 40;

/**
 * Las hojas del libro con la fila que parece su encabezado (la primera con al
 * menos tres celdas de texto) y cuántas filas tienen debajo. Es lo que Hugo
 * ve para elegir las columnas del anexo con su nombre exacto.
 */
export function encabezadosDelLibro(hojas: readonly Hoja[]) {
  return hojas.map((h) => {
    const i = h.filas.slice(0, MAX_FILA_ENCABEZADO).findIndex((f) => f.filter((c) => typeof c === "string" && c.trim()).length >= 3);
    if (i < 0) return { hoja: h.nombre, encabezados: [], filas: h.filas.length };
    const encabezados = h.filas[i].map((c) => String(c ?? "").trim()).filter(Boolean).slice(0, MAX_ENCABEZADOS);
    return { hoja: h.nombre, encabezados, filas: h.filas.slice(i + 1).filter((f) => f.some((c) => valorAnexo(c) !== null)).length };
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
