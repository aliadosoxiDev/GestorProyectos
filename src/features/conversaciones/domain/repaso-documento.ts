import { plano } from "./hoja-calculo";

/**
 * Lo que el código revisa de un documento al armarlo, para que Hugo no lo
 * cuente de memoria: dijo que había cambiado una fila que seguía igual, dejó
 * los datos generales dos veces y siguió sobre una versión a la que le faltaban
 * condiciones (docs/incidentes/2026-12-solicitud-con-condiciones-perdidas.md).
 */
type Tabla = { columnas: string[]; filas: string[][] };
type Seccion = { encabezado: string; tabla?: Tabla };
type Documento = { ficha?: { dato: string; detalle: string }[]; secciones: Seccion[] };

const nombreSeccion = (s: Seccion, i: number) => s.encabezado.trim() || `sección ${i + 1} sin título`;

/** Sin las opciones vacías y sin depender del orden de los campos. */
const huella = (valor: unknown): string =>
  JSON.stringify(valor, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== "").sort(([a], [b]) => a.localeCompare(b)))
      : v,
  ) ?? "";

const PARTES: Record<string, string> = {
  titulo: "el título",
  subtitulo: "el subtítulo",
  nota: "la nota",
  ficha: "la tabla ficha del inicio",
  firmas: "las firmas",
  piePagina: "el pie de página",
  membrete: "el membrete",
  orientacion: "la orientación",
  color: "el color",
  colorTabla: "el color de las tablas",
  unaPagina: "el ajuste a una página",
  para: "para quién es",
};

/** Qué cambió de verdad entre dos versiones y qué secciones quedaron idénticas. */
export function compararVersiones<D extends Documento>(antes: D, despues: D): { cambios: string[]; sinCambios: string[] } {
  const cambios: string[] = [];
  for (const [clave, nombre] of Object.entries(PARTES)) {
    const [a, b] = [antes[clave as keyof D], despues[clave as keyof D]];
    if (huella(a) === huella(b)) continue;
    cambios.push(`${a === undefined ? "se agregó" : b === undefined ? "se quitó" : "cambió"} ${nombre}`);
  }

  const sinCambios: string[] = [];
  const quedan = antes.secciones.map((s, i) => ({ s, i }));
  const sacar = (cumple: (s: Seccion) => boolean) => {
    const k = quedan.findIndex(({ s }) => cumple(s));
    return k >= 0 ? quedan.splice(k, 1)[0] : undefined;
  };
  // Primero las idénticas: así una sección movida o con el título repetido no cuenta como cambiada.
  const nuevas = despues.secciones.map((s, i) => ({ s, i })).filter(({ s, i }) => {
    if (!sacar((v) => huella(v) === huella(s))) return true;
    sinCambios.push(nombreSeccion(s, i));
    return false;
  });
  const sinNumero = (s: Seccion) => plano(s.encabezado).replace(/^\d+[.\s]*/, "");
  for (const { s, i } of nuevas) {
    cambios.push(`${sacar((v) => sinNumero(v) === sinNumero(s)) ? "cambió" : "se agregó"} la sección «${nombreSeccion(s, i)}»`);
  }
  for (const { s, i } of quedan) cambios.push(`se quitó la sección «${nombreSeccion(s, i)}»`);
  return { cambios, sinCambios };
}

/** Menos filas iguales que esto pueden ser coincidencia. */
const FILAS_REPETIDAS = 3;

/** Las dos tablas de un documento que dicen lo mismo, o null. */
export function tablasRepetidas(doc: Documento): [string, string] | null {
  const tablas = [
    ...(doc.ficha?.length ? [{ donde: "la tabla ficha del inicio", filas: doc.ficha.map((f) => [f.dato, f.detalle]) }] : []),
    ...doc.secciones.flatMap((s, i) => (s.tabla ? [{ donde: `la sección «${nombreSeccion(s, i)}»`, filas: s.tabla.filas }] : [])),
  ].map(({ donde, filas }) => ({ donde, filas: new Set(filas.map((f) => f.map(plano).join("|"))) }));
  for (const [i, a] of tablas.entries()) {
    for (const b of tablas.slice(i + 1)) {
      const iguales = [...a.filas].filter((f) => b.filas.has(f)).length;
      if (iguales >= FILAS_REPETIDAS && iguales >= Math.min(a.filas.size, b.filas.size) / 2) return [a.donde, b.donde];
    }
  }
  return null;
}

/** Un nombre de archivo, sin tomar las direcciones web, que sí se pueden citar. */
const ARCHIVO = /(?<![^\s[(«"“])(?!https?:|www\.)[^\s[\]()«»"“”]*[\p{L}\d_-]\.(?:pdf|docx?|xls[xm]?|pptx?|csv|zip)(?![\p{L}\d])/giu;

/** Los archivos que nombra un texto. En una cita entre corchetes o comillas, el nombre completo con sus espacios. */
export function archivosNombrados(textos: readonly string[]): string[] {
  const nombres = textos.flatMap((texto) =>
    [...texto.matchAll(ARCHIVO)].map((m) => {
      const fin = m.index + m[0].length;
      const abre = Math.max(...["[", "«", "“"].map((c) => texto.lastIndexOf(c, m.index)));
      const cierra = Math.max(...["]", "»", "”"].map((c) => texto.lastIndexOf(c, m.index)));
      return (abre > cierra ? texto.slice(abre + 1, fin) : m[0]).trim();
    }),
  );
  return [...new Set(nombres)];
}

const VACIAS = new Set(["para", "del", "los", "las", "con", "por", "una", "que"]);
const MIN_PALABRAS_IGUALES = 4;
const PARECIDO = 0.7;

const palabrasDe = (archivo: string) => [...new Set(archivo.slice(37).replace(/\.\w+$/, "").split("-").filter((p) => p.length > 2 && !VACIAS.has(p)))];

/** Si dos archivos parecen el mismo documento por su nombre. El nombre se corta a 80 letras: la última palabra puede venir incompleta. */
export function mismoDocumento(a: string, b: string): boolean {
  const [x, y] = [palabrasDe(a), palabrasDe(b)];
  const igual = (p: string, q: string) => p === q || (p.length > 3 && p === x.at(-1) && q.startsWith(p)) || (q.length > 3 && q === y.at(-1) && p.startsWith(q));
  const comunes = x.filter((p) => y.some((q) => igual(p, q))).length;
  const menor = Math.min(x.length, y.length);
  if (comunes === menor && x.length === y.length) return true;
  return comunes >= MIN_PALABRAS_IGUALES && comunes / menor >= PARECIDO;
}

const DOCUMENTO = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}-[a-z0-9-]{1,80}\.(?:pdf|docx)/g;
const base = (archivo: string) => archivo.replace(/\.\w+$/, "");

/** El último documento parecido que se entregó en el chat después de este, o null. Los textos van del más viejo al más nuevo. */
export function versionMasReciente(archivo: string, textos: readonly string[]): string | null {
  // Por su primera aparición: volver a nombrar uno viejo no lo hace nuevo.
  const entregados = new Map<string, string>();
  for (const [nombre] of textos.join("\n").matchAll(DOCUMENTO)) if (!entregados.has(base(nombre))) entregados.set(base(nombre), nombre);
  const nombres = [...entregados.values()];
  const desde = nombres.findIndex((n) => base(n) === base(archivo));
  if (desde < 0) return null;
  return nombres.slice(desde + 1).findLast((n) => mismoDocumento(n, archivo)) ?? null;
}

/** Sin tildes ni mayúsculas y del mismo largo, para citar después el pasaje como está escrito. */
const llano = (t: string) => t.replace(/\p{L}/gu, (c) => c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());

/**
 * Lo que el equipo pidió quitar o corregir y todavía aparece, con el pasaje.
 * Hugo ponía el dato nuevo en la tabla y volvía a escribir el viejo en una
 * frase que tomaba de la ficha del proyecto.
 */
export function pasajesPorQuitar(textos: readonly string[], terminos: readonly string[]): { termino: string; pasaje: string }[] {
  const escritos = textos.map((t) => t.normalize("NFC"));
  return terminos.flatMap((termino) => {
    const palabras = llano(termino.normalize("NFC")).trim().split(/\s+/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    // Un signo o una letra suelta ("$") está en cualquier documento.
    if ((palabras.join("").match(/[\p{L}\d]/gu)?.length ?? 0) < 2) return [];
    // Palabra o cifra completa: "12 sedes" no está en "112 sedes", ni "15" en "15.191".
    const patron = new RegExp(`(?<![\\p{L}\\d]|\\d[.,])${palabras.join("\\s+")}(?:e?s)?(?![\\p{L}\\d]|[.,]\\d)`, "u");
    for (const texto of escritos) {
      const m = patron.exec(llano(texto));
      if (m) return [{ termino, pasaje: texto.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).trim() }];
    }
    return [];
  });
}

/** Las frases que siguen escritas tal cual en el documento, sin mirar tildes, mayúsculas ni espacios. */
export function siguenEscritas(frases: readonly string[], textos: readonly string[]): string[] {
  const llanos = textos.map(plano);
  return frases.filter((f) => llanos.some((t) => t.includes(plano(f))));
}
