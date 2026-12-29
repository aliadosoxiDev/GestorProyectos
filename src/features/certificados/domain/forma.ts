import type { CertificadoRedactado, NumeralCertificado, TablaCertificado } from "@/db/schema";
import { sinRayas as quitarRayas } from "@/lib/texto";
import { claveEncabezado } from "@/lib/libros";
import { columnaDane } from "./consolidar";

/** Largo máximo del membrete: una línea con la entidad, no el documento. */
const MAX_MEMBRETE = 200;

/** Largo máximo de quién certifica: el cargo o la dependencia en una a tres líneas. */
const MAX_QUIEN = 250;

/** Largo máximo de la nota para la entidad: un recuadro que se lee antes de firmar, no un informe. */
const MAX_NOTA = 1_800;

/** Con menos no dice qué revisar: es un resto del modelo. */
const MIN_NOTA = 200;

/** Tabla en markdown: el Word la imprime con sus barras. */
const MARKDOWN_TABLA = /\|\s*:?-{3,}|^\s*\|.*\|\s*$/m;

/** Letras de otros alfabetos que se cuelan en modelos multilingües (chino, japonés, coreano, cirílico). */
const OTRO_ALFABETO = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}]/u;

/** Restos del trabajo del modelo que no son del documento: referencias a tablas por ID, nombres de herramientas, instrucciones. */
const RESTOS = [
  { patron: /\[\s*T\d{1,3}\s*\]|\btablas?\s+T\d{1,3}\b/i, que: "una referencia a una tabla por su ID" },
  { patron: /\b(armarTabla|calcularTablasExpediente|cruzarTablasExpediente|leerTablasExpediente|tablaDeDatos|buscarEnExpediente|leerDocumentoExpediente)\b/, que: "el nombre de una herramienta" },
  { patron: /\baqu[ií] va\b|\bel modelo (pidi[oó]|debe)\b|\bque devuelva la herramienta\b|\bel c[oó]digo (agrega|pone)\b/i, que: "una instrucción en vez del texto" },
];

/** Todo el texto del documento con el lugar donde está, para decir dónde corregir. */
export function textosDelDocumento(c: CertificadoRedactado): { donde: string; texto: string }[] {
  const out: { donde: string; texto: string }[] = [];
  const add = (donde: string, texto: string | undefined | null) => texto && out.push({ donde, texto });
  add("el membrete", c.membrete);
  add("el título", c.titulo);
  add("el lugar y la fecha", c.lugarYFecha);
  c.destinatario.forEach((t) => add("el destinatario", t));
  add("la referencia", c.referencia?.texto);
  add("quién certifica", c.quienCertifica);
  c.introduccion.forEach((t) => add("la introducción", t));
  for (const f of c.ficha) {
    add(`la ficha (${f.dato})`, f.dato);
    add(`la ficha (${f.dato})`, f.detalle);
  }
  for (const n of [...c.numerales, ...(c.despuesDeFirma ?? [])]) {
    const donde = n.titulo.trim() ? `el numeral "${n.titulo.trim().slice(0, 60)}"` : "un numeral sin título";
    add(donde, n.titulo);
    [...n.parrafos, ...n.notas, ...n.vinetas].forEach((t) => add(donde, t));
    n.tabla?.filas.flat().forEach((t) => add(`la tabla de ${donde}`, t));
  }
  c.cierre.forEach((t) => add("el cierre", t));
  add("la nota para la entidad", c.notaParaLaEntidad);
  return out;
}

/** Si el numeral trae algo que leer: texto, viñetas o tabla. */
export const conCuerpo = (n: NumeralCertificado) =>
  [...n.parrafos, ...n.notas, ...n.vinetas].some((t) => t.trim()) || (n.tabla?.filas.length ?? 0) > 0 || Boolean(n.tablaDeDatos);

const clave = (t: string) => claveEncabezado(t).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Lo que un documento trae mal armado, sin importar qué modelo lo escribió:
 * numerales sin texto, un campo corto con el documento entero adentro,
 * párrafos o filas repetidos, tablas en markdown, restos del trabajo del
 * modelo y letras de otro alfabeto. Cada error dice dónde está, para que Hugo
 * lo corrija y, si no lo corrige, quede en los pendientes.
 */
export function erroresDeForma(c: CertificadoRedactado): string[] {
  const errores: string[] = [];

  for (const n of [...c.numerales, ...(c.despuesDeFirma ?? [])]) {
    if (n.titulo.trim() && !n.seccion && !conCuerpo(n)) errores.push(`El numeral "${n.titulo.trim()}" no tiene texto. Escribe su contenido completo.`);
  }

  if (c.membrete.length > MAX_MEMBRETE || c.membrete.includes("\n")) {
    errores.push(`El membrete tiene ${c.membrete.length} caracteres. Lleva solo la entidad, p. ej. [Membrete de la Gobernación de Risaralda]. El texto del documento va en sus campos.`);
  }
  if (c.quienCertifica.length > MAX_QUIEN) {
    errores.push(`Quién certifica tiene ${c.quienCertifica.length} caracteres. Lleva solo el cargo en mayúsculas, o vacío en una carta. En calidad de qué se certifica va en la introducción.`);
  }

  const vistos = new Map<string, string>();
  const repetidos = new Set<string>();
  for (const [donde, lista] of [
    ["la introducción", c.introduccion],
    ["el cierre", c.cierre],
    ...[...c.numerales, ...(c.despuesDeFirma ?? [])].map((n) => [`el numeral "${n.titulo.trim().slice(0, 60)}"`, n.parrafos] as const),
  ] as const) {
    for (const p of lista) {
      const k = clave(p);
      if (k.length < 60) continue;
      if (vistos.has(k)) repetidos.add(`${donde} repite un párrafo de ${vistos.get(k)}`);
      else vistos.set(k, donde);
    }
  }
  for (const r of repetidos) errores.push(`${r[0].toUpperCase()}${r.slice(1)}. Déjalo una sola vez.`);

  const etiquetas = new Map<string, number>();
  for (const f of c.ficha) etiquetas.set(clave(f.dato), (etiquetas.get(clave(f.dato)) ?? 0) + 1);
  const dobles = c.ficha.filter((f, i) => etiquetas.get(clave(f.dato))! > 1 && c.ficha.findIndex((g) => clave(g.dato) === clave(f.dato)) === i);
  for (const f of dobles) errores.push(`La ficha tiene ${etiquetas.get(clave(f.dato))} filas "${f.dato}". Deja una sola con el dato completo.`);
  for (const f of c.ficha) {
    if (f.dato.trim() && !f.detalle.trim()) errores.push(`La fila "${f.dato}" de la ficha está vacía. Escribe el dato o déjalo entre corchetes.`);
  }

  const avisados = new Set<string>();
  const avisar = (texto: string) => {
    if (!avisados.has(texto)) errores.push(texto);
    avisados.add(texto);
  };
  for (const { donde, texto } of textosDelDocumento(c)) {
    if (MARKDOWN_TABLA.test(texto)) avisar(`${donde} trae una tabla en markdown. Las tablas van en el campo tabla o en tablaDeDatos.`);
    if (OTRO_ALFABETO.test(texto)) avisar(`${donde} tiene letras de otro alfabeto (${texto.match(OTRO_ALFABETO)![0]}). Escribe todo en español.`);
    for (const r of RESTOS) if (r.patron.test(texto)) avisar(`${donde} tiene ${r.que} ("${texto.match(r.patron)![0]}"). El documento va sin restos del trabajo de lectura.`);
  }
  return errores.map((e) => `${e[0].toUpperCase()}${e.slice(1)}`);
}

/** Si la nota para la entidad quedó casi vacía o es un informe. Se arregla aparte, sin rehacer el documento. */
export function errorDeNota(nota: string): string | null {
  const largo = nota.trim().length;
  if (largo >= MIN_NOTA && largo <= MAX_NOTA) return null;
  return `La nota para la entidad tiene ${largo} caracteres y debe tener entre ${MIN_NOTA} y ${MAX_NOTA}: lo que hay que revisar antes de firmar, con cifras, sin repetir el documento.`;
}

/** Raya o semirraya por puntuación natural, interpunto por coma y sin las citas de markdown ("> "). */
const sinRayas = (t: string) => quitarRayas(t.replace(/^[ \t]*>[ \t]?/gm, "")).replace(/\s*·\s*/g, ", ");

/** El municipio como está en la ficha del proyecto: "APIA" es Apía. */
export function municipioDeLaFicha(municipios: readonly string[]) {
  const porClave = new Map(municipios.map((m) => [claveEncabezado(m), m]));
  return (valor: string) => porClave.get(claveEncabezado(valor)) ?? valor;
}

function tablaLimpia(t: TablaCertificado | null, municipio: (v: string) => string): TablaCertificado | null {
  return t && { columnas: t.columnas.map(sinRayas), filas: t.filas.map((f) => f.map((v) => sinRayas(municipio(v)))) };
}

const contenidoDe = (n: NumeralCertificado) => [n.titulo, ...n.parrafos, ...n.notas, ...n.vinetas].map(clave).join("|");
const mismoNumeral = (a: NumeralCertificado, b: NumeralCertificado) => contenidoDe(a) === contenidoDe(b);

/**
 * Cada sección una sola vez y de su lado de la firma. En una cotización
 * (`firmaAntes`) la carta se firma primero y las especificaciones van después,
 * aunque el modelo las entregue antes o en los dos lados. En un certificado,
 * lo que ya está antes de la firma no se repite después.
 */
export function seccionesEnSuLugar(c: CertificadoRedactado, firmaAntes: boolean): CertificadoRedactado {
  const despues = c.despuesDeFirma ?? [];
  if (!firmaAntes) return despues.length ? { ...c, despuesDeFirma: despues.filter((n) => !c.numerales.some((m) => mismoNumeral(m, n))) } : c;
  // Con el mismo título basta: el modelo a veces cambia una palabra entre las dos copias. Vale la que ya está en su lugar.
  const conTitulo = c.numerales.filter((n) => n.titulo.trim() && !despues.some((m) => clave(m.titulo) === clave(n.titulo)));
  return { ...c, numerales: c.numerales.filter((n) => !n.titulo.trim()), despuesDeFirma: [...conTitulo, ...despues] };
}

const sinRepetir = (lista: readonly string[]) => lista.filter((p, i) => !p.trim() || lista.findIndex((q) => clave(q) === clave(p)) === i);

/**
 * Lo que el código arregla sin preguntar: rayas, semirrayas e interpuntos por
 * coma, párrafos y filas de la ficha idénticos una sola vez, y los municipios
 * de las tablas con el nombre de la ficha.
 */
/** El membrete es solo la entidad: los saltos se unen y el verbo que se cuela al final va en su campo. */
const membreteEnUnaLinea = (texto: string) =>
  texto
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\s,:]*\b(hacen? constar( que)?|certific(a|an|o)( que)?)\s*:?$/i, "");

export function limpiarForma(c: CertificadoRedactado, municipios: readonly string[]): CertificadoRedactado {
  const municipio = municipioDeLaFicha(municipios);
  const numeral = (n: NumeralCertificado): NumeralCertificado => ({
    ...n,
    titulo: sinRayas(n.titulo),
    parrafos: sinRepetir(n.parrafos).map(sinRayas),
    notas: n.notas.map(sinRayas),
    vinetas: n.vinetas.map(sinRayas),
    tabla: tablaLimpia(n.tabla, municipio),
  });
  const ficha = c.ficha
    .filter((f, i) => c.ficha.findIndex((g) => clave(g.dato) === clave(f.dato) && clave(g.detalle) === clave(f.detalle)) === i)
    .map((f) => ({ dato: sinRayas(f.dato), detalle: sinRayas(f.detalle) }));
  return {
    ...c,
    membrete: membreteEnUnaLinea(sinRayas(c.membrete)),
    titulo: c.titulo === undefined ? undefined : sinRayas(c.titulo),
    lugarYFecha: sinRayas(c.lugarYFecha),
    destinatario: c.destinatario.map(sinRayas),
    referencia: c.referencia && { ...c.referencia, texto: sinRayas(c.referencia.texto) },
    quienCertifica: sinRayas(c.quienCertifica),
    introduccion: sinRepetir(c.introduccion).map(sinRayas),
    ficha,
    // Un numeral sin título ni texto es relleno del modelo.
    numerales: c.numerales.filter((n) => n.titulo.trim() || conCuerpo(n)).map(numeral),
    cierre: sinRepetir(c.cierre).map(sinRayas),
    firmas: c.firmas.map((f) => ({ nombre: sinRayas(f.nombre), cargo: sinRayas(f.cargo), entidad: sinRayas(f.entidad) })),
    despuesDeFirma: c.despuesDeFirma?.map(numeral),
    // El recuadro de la nota no lleva negritas.
    notaParaLaEntidad: sinRayas(c.notaParaLaEntidad).replaceAll("**", ""),
  };
}

/** Lo que el anexo dice de cada municipio: cuántas sedes o activos tiene y su código DANE de cinco cifras. */
export type Municipios = Map<string, { nombre: string; filas: number; dane: Set<string> }>;

/**
 * Los municipios del anexo con sus filas y su código DANE. El de cinco
 * cifras sale del código de sede o de establecimiento (12 cifras: la zona y
 * después el municipio).
 */
export function municipiosDelAnexo(sedes: TablaCertificado): Municipios {
  const m = sedes.columnas.findIndex((c) => /^municipio\b/.test(claveEncabezado(c)));
  const d = columnaDane(sedes.columnas);
  const out: Municipios = new Map();
  if (m < 0) return out;
  for (const f of sedes.filas) {
    const nombre = String(f[m] ?? "").trim();
    if (!nombre || /^total\b/.test(claveEncabezado(f[0]))) continue;
    const k = claveEncabezado(nombre);
    const actual = out.get(k) ?? { nombre, filas: 0, dane: new Set<string>() };
    actual.filas++;
    const codigo = d >= 0 ? String(f[d] ?? "").replace(/\D/g, "") : "";
    if (codigo.length === 12) actual.dane.add(codigo.slice(1, 6));
    out.set(k, actual);
  }
  return out;
}

/**
 * Los códigos DANE de los municipios del proyecto que el documento escribe y
 * el anexo no trae, en el texto, la nota o las tablas: el modelo los completó
 * de memoria.
 */
export function codigosDesconocidos(c: CertificadoRedactado, delAnexo: ReadonlySet<string>): string[] {
  const municipios = new Set([...delAnexo].map((d) => d.slice(1, 6)));
  const inventados = new Map<string, string>();
  for (const { donde, texto } of textosDelDocumento(c)) {
    for (const [codigo] of texto.matchAll(/\b[1-4]\d{11}\b/g)) if (municipios.has(codigo.slice(1, 6)) && !delAnexo.has(codigo)) inventados.set(codigo, donde);
  }
  if (!inventados.size) return [];
  const [codigo, donde] = [...inventados][0];
  return [`El documento trae ${inventados.size} códigos DANE que no están en el anexo, p. ej. ${codigo} en ${donde}. Quítalos con la frase que los menciona: los códigos correctos son los del anexo.`];
}

/** Numera los títulos si el modelo los entregó todos sin número. */
export function conNumeros(numerales: readonly NumeralCertificado[]): NumeralCertificado[] {
  const titulados = numerales.filter((n) => n.titulo.trim() && !n.seccion);
  const numerado = (t: string) => /^\s*(\d|(primer|segund|tercer|cuart|quint|sext|s[eé]ptim|octav|noven|d[eé]cim)[oa]\b)/i.test(t);
  if (titulados.length < 2 || titulados.some((n) => numerado(n.titulo))) return [...numerales];
  return numerales.map((n) => (titulados.includes(n) ? { ...n, titulo: `${titulados.indexOf(n) + 1}. ${n.titulo.trim()}` } : n));
}

/**
 * Los códigos DANE de las tablas que son de un municipio ajeno al proyecto.
 * Las cifras 2 a 6 del código son el municipio: uno que no está en el anexo
 * no se copió de ninguna parte, lo inventó el modelo.
 */
export function codigosAjenos(c: CertificadoRedactado, municipios: Municipios): string[] {
  const conocidos = new Set([...municipios.values()].flatMap((m) => [...m.dane]));
  if (!conocidos.size) return [];
  return [...c.numerales, ...(c.despuesDeFirma ?? [])].flatMap((n) => {
    const deCodigos = (n.tabla?.columnas ?? []).flatMap((col, i) => (/\bdane\b/.test(claveEncabezado(col)) ? [i] : []));
    const ajenos = (n.tabla?.filas ?? [])
      .flatMap((f) => deCodigos.map((i) => String(f[i] ?? "").replace(/\D/g, "")))
      .filter((d) => d.length === 12 && !conocidos.has(d.slice(1, 6)));
    if (!ajenos.length) return [];
    return [`La tabla de "${n.titulo.trim() || "un numeral"}" trae ${ajenos.length} códigos DANE que no son de los municipios del proyecto, p. ej. ${ajenos[0]}. No escribas códigos de memoria: cita en tablaDeDatos la tabla armada con el anexo.`];
  });
}

const entero = (t: string) => (/^\d{1,3}(\.\d{3})*$|^\d+$/.test(t.trim()) ? Number(t.trim().replace(/\./g, "")) : null);

/**
 * Las tablas por municipio que Hugo escribió a mano, cruzadas con el anexo:
 * el código DANE del municipio y la cantidad de sedes. Las que armó el código
 * con tablaDeDatos ya cuadran; estas no.
 */
export function cifrasPorMunicipio(c: CertificadoRedactado, municipios: Municipios): string[] {
  if (!municipios.size) return [];
  const errores: string[] = [];
  for (const n of [...c.numerales, ...(c.despuesDeFirma ?? [])]) {
    const t = n.tabla;
    if (!t || n.tablaDeDatos) continue;
    const m = t.columnas.findIndex((col) => /^municipio\b/.test(claveEncabezado(col)));
    if (m < 0) continue;
    const dane = t.columnas.findIndex((col) => /\bdane\b/.test(claveEncabezado(col)));
    const sedes = t.columnas.findIndex((col) => /^sedes\b/.test(claveEncabezado(col)));
    for (const fila of t.filas) {
      const datos = municipios.get(claveEncabezado(fila[m]));
      if (!datos) continue;
      const codigo = dane >= 0 ? String(fila[dane] ?? "").replace(/\D/g, "") : "";
      if (codigo.length === 5 && datos.dane.size && !datos.dane.has(codigo)) {
        errores.push(`La tabla de "${n.titulo.trim() || "un numeral"}" da a ${datos.nombre} el código DANE ${codigo} y el anexo indica ${[...datos.dane].join(", ")}.`);
      }
      const cantidad = sedes >= 0 ? entero(String(fila[sedes] ?? "")) : null;
      if (cantidad !== null && cantidad !== datos.filas) {
        errores.push(`La tabla de "${n.titulo.trim() || "un numeral"}" da a ${datos.nombre} ${cantidad} sedes y el anexo tiene ${datos.filas}.`);
      }
    }
  }
  return errores;
}
