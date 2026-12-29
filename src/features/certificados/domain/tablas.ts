import type { TablaCertificado, TablaDeDatos } from "@/db/schema";
import { claveEncabezado, type Valor } from "@/lib/libros";

/** Filas con su encabezado: el anexo del proyecto o una tabla de un libro del expediente. */
export type Fuente = { columnas: readonly string[]; filas: readonly (readonly Valor[])[] };

/** Lo que se pone en una celda que la entidad debe llenar. */
const VACIA = "[ ]";

const AMBITO = /\{ambito\}/gi;

const numero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

/** El número de una celda: un número, o un texto como "1.534" o "12,5". Null si no es cifra. */
export function cifra(v: Valor): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$|^-?\d+\.\d+$/.test(t)) return null;
  // Con coma decimal o puntos de miles se lee en formato colombiano. Un solo punto con decimales, en formato inglés.
  if (/^-?\d+\.\d+$/.test(t) && !/^-?\d{1,3}\.\d{3}$/.test(t)) return Number(t);
  return Number(t.replace(/\./g, "").replace(",", "."));
}

/** Una celda como texto para el Word: fechas en día, mes y año, y lo demás tal cual. */
function texto(v: Valor): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return new Intl.DateTimeFormat("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(v);
  if (typeof v === "boolean") return v ? "Sí" : "No";
  return String(v).trim();
}

/** Clave de comparación de un valor: el mismo municipio con o sin tilde, o el mismo código como número o texto, coinciden. */
const clave = (v: Valor) => claveEncabezado(v === null || v === undefined || String(v).trim() === "" ? "(vacío)" : typeof v === "number" ? String(v) : (v as string));

/** El valor que cuenta o filtra las celdas con algo: un portátil asignado, no un vacío ni un cero. */
export const CON_DATO = "(con dato)";

const coincide = (valores: ReadonlySet<string>, v: Valor) => valores.has(clave(v)) || (valores.has(clave(CON_DATO)) && clave(v) !== clave(null) && cifra(v) !== 0);

const comparar = new Intl.Collator("es", { numeric: true, sensitivity: "base" }).compare;

/**
 * En un documento de un municipio, el filtro por municipio es siempre el del
 * documento: Hugo lee una vez para todos y a veces cita la tabla de otro.
 */
export function alMunicipioDelDocumento(spec: TablaDeDatos): TablaDeDatos {
  return { ...spec, filtro: spec.filtro.map(f => (/^municipio\b/.test(claveEncabezado(f.columna)) ? { ...f, valores: ["{ambito}"] } : f)) };
}

/**
 * Un documento que no es de un municipio (una cotización, una secretaría) no
 * filtra el municipio por su ámbito: "Equipos de cómputo" no es un municipio y
 * la tabla saldría vacía. Lleva todas las filas, con el municipio de cada una.
 */
export function sinMunicipioDelAmbito(spec: TablaDeDatos): TablaDeDatos {
  const porAmbito = spec.filtro.find((f) => /^municipio\b/.test(claveEncabezado(f.columna)) && f.valores.some((v) => v.search(AMBITO) >= 0));
  if (!porAmbito) return spec;
  const { columna } = porAmbito;
  const tiene = (c: string | null) => claveEncabezado(c) === claveEncabezado(columna);
  // Una tabla sin nombres de fila (solo cuentas) ya es del total: no necesita el municipio.
  const conMunicipio = !spec.columnas.some((c) => c.tipo === "valor") || spec.columnas.some((c) => tiene(c.columna));
  return {
    ...spec,
    filtro: spec.filtro.filter((f) => f !== porAmbito),
    agruparPor: !spec.agruparPor.length || spec.agruparPor.some(tiene) ? spec.agruparPor : [columna, ...spec.agruparPor],
    ordenarPor: spec.ordenarPor.some(tiene) ? spec.ordenarPor : [columna, ...spec.ordenarPor],
    columnas: conMunicipio ? spec.columnas : [{ titulo: "Municipio", tipo: "valor", columna, valores: null }, ...spec.columnas],
  };
}

/** Una tabla de puras cifras o celdas por llenar no dice de qué es cada fila: el modelo la armó sin la columna que las nombra. */
export const sinNombres = ({ filas }: TablaCertificado) => filas.length > 1 && filas.every((f) => f.every((v) => /^[\d.,\s[\]$]*$/.test(v)));

const esMunicipio = (columna: string) => /^municipio\b/.test(claveEncabezado(columna));

/**
 * La tabla completa en vez de una igual que Hugo armó solo para algunos
 * municipios mientras leía: en una solicitud de cotización de 139 sedes citó
 * la de 5 municipios y al proveedor le faltaban 95. Si citó varias partes, las
 * partes se quedan.
 */
export function tablaSinRecortar(id: string, tablas: Readonly<Record<string, TablaDeDatos>>, citadas: readonly string[]): string {
  const forma = (t: TablaDeDatos) => JSON.stringify([t.origen, t.agruparPor, t.columnas.map((c) => [c.titulo, c.tipo, c.columna, c.valores]), t.filtro.filter((f) => !esMunicipio(f.columna))]);
  const spec = tablas[id];
  if (!spec?.filtro.some((f) => esMunicipio(f.columna))) return id;
  const iguales = Object.keys(tablas).filter((k) => k !== id && forma(tablas[k]) === forma(spec));
  if (iguales.some((k) => citadas.includes(k))) return id;
  return iguales.find((k) => !tablas[k].filtro.some((f) => esMunicipio(f.columna))) ?? id;
}

export type TablaArmada = TablaCertificado & { filasDeDatos: number };

/**
 * Arma la tabla con las filas de la fuente: filtra (con `{ambito}` cambiado
 * por el municipio o el grupo del documento), agrupa, cuenta y suma, y agrega
 * la fila de total. Así las cifras del certificado cuadran con la fuente.
 */
export function armarTablaDeDatos(fuente: Fuente, spec: TablaDeDatos, ambito: string): TablaArmada | { error: string } {
  const indices = new Map(fuente.columnas.map((c, i) => [claveEncabezado(c), i]));
  const faltan = new Set<string>();
  const pos = (columna: string | null) => {
    const i = columna === null ? undefined : indices.get(claveEncabezado(columna));
    if (i === undefined) faltan.add(columna ?? "(sin columna)");
    return i ?? -1;
  };

  const filtros = spec.filtro.map((f) => ({
    i: pos(f.columna),
    valores: new Set(f.valores.map((v) => clave(v.replace(AMBITO, ambito)))),
  }));
  const grupo = spec.agruparPor.map(pos);
  const orden = spec.ordenarPor.map(pos);
  const columnas = spec.columnas.map((c) => ({
    ...c,
    i: c.tipo === "contar" || c.tipo === "numero" || c.tipo === "vacia" ? -1 : pos(c.columna),
    valores: new Set((c.valores ?? []).map((v) => clave(v.replace(AMBITO, ambito)))),
  }));
  if (faltan.size > 0) return { error: `La fuente no tiene las columnas ${[...faltan].join(", ")}. Columnas: ${fuente.columnas.join(", ")}.` };
  if (columnas.length === 0) return { error: "La tabla no tiene columnas." };

  const filas = fuente.filas.filter((f) => filtros.every(({ i, valores }) => coincide(valores, f[i])));
  const ordenar = (a: readonly Valor[], b: readonly Valor[]) => {
    for (const i of orden) {
      const c = comparar(texto(a[i]), texto(b[i]));
      if (c !== 0) return c;
    }
    return 0;
  };

  // Sin agrupar, cada fila de la fuente es un grupo de una fila.
  let grupos: (readonly Valor[])[][];
  if (grupo.length === 0) {
    grupos = [...filas].sort(ordenar).map((f) => [f]);
  } else {
    const porClave = new Map<string, (readonly Valor[])[]>();
    for (const f of filas) {
      const k = grupo.map((i) => clave(f[i])).join("|");
      porClave.set(k, [...(porClave.get(k) ?? []), f]);
    }
    grupos = [...porClave.values()].sort((a, b) => {
      for (const i of [...grupo, ...orden]) {
        const c = comparar(texto(a[0][i]), texto(b[0][i]));
        if (c !== 0) return c;
      }
      return 0;
    });
  }

  const calcular = (c: (typeof columnas)[number], filasGrupo: readonly (readonly Valor[])[], n: number): string => {
    switch (c.tipo) {
      case "valor":
        return texto(filasGrupo[0]?.[c.i]);
      case "numero":
        return String(n);
      case "contar":
        return numero.format(filasGrupo.length);
      case "contarSi":
        return numero.format(filasGrupo.filter((f) => coincide(c.valores, f[c.i])).length);
      case "sumar":
        return numero.format(filasGrupo.reduce((s, f) => s + (cifra(f[c.i]) ?? 0), 0));
      case "distintos":
        return numero.format(new Set(filasGrupo.map((f) => clave(f[c.i]))).size);
      case "vacia":
        return VACIA;
    }
  };

  const cuerpo = grupos.map((g, k) => columnas.map((c) => calcular(c, g, k + 1)));
  if (spec.total && cuerpo.length > 0) {
    const total = columnas.map((c) => (c.tipo === "valor" || c.tipo === "numero" ? "" : calcular(c, filas, 0)));
    // Sin nada que sumar o contar, la fila de total saldría vacía.
    if (total.some((v) => v !== "")) {
      total[0] = "Total";
      cuerpo.push(total);
    }
  }
  return { columnas: columnas.map((c) => c.titulo), filas: cuerpo, filasDeDatos: filas.length };
}
