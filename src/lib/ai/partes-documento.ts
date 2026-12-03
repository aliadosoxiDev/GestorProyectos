import "server-only";
import type { FilePart, TextPart } from "ai";
import { MIME_EXCEL, MIME_WORD, textoDeExcel, textoDeWord } from "./texto-office";
import { leerPdf } from "./texto-pdf";

/** Un documento del expediente ya descargado de Storage. */
export type DocumentoEntrada = {
  nombre: string;
  mimeType: string;
  contenido: Uint8Array;
};

/** Cuánto expediente cabe en una petición al modelo activo (ver `presupuestoExpediente`). */
export type Presupuesto = {
  /** Tokens que pueden ocupar los documentos. */
  maxTokens: number;
  /** Páginas de PDF que pueden ir como archivo. */
  maxPaginasArchivo: number;
  /** Bytes de PDF e imágenes que pueden ir como archivo. */
  maxBytesArchivo: number;
  /** False si el modelo no lee PDF: siempre recibe el texto extraído. */
  pdfComoArchivo: boolean;
};

/**
 * Máximo de caracteres que se envían de un documento de texto (TXT, JSON).
 * Unos 15K tokens: basta para que el modelo vea estructura y contenido sin que
 * un archivo de datos llene la ventana de contexto.
 */
export const MAX_CARACTERES_TEXTO = 50_000;

/**
 * Máximo de caracteres de un Word, un Excel o el texto de un PDF. Más alto que
 * el de un TXT: un documento técnico completo es lo que el evaluador tiene que
 * leer, y sus últimas secciones (riesgos, sostenibilidad, indicadores) son
 * requisitos. Unos 100K tokens.
 */
export const MAX_CARACTERES_OFFICE = 300_000;

/** Filas de muestra que se envían de un CSV, además del encabezado. */
export const FILAS_MUESTRA_CSV = 50;

/**
 * Caracteres por token para estimar sin llamar a la API. El español con cifras
 * y tablas da entre 3 y 4: se usa el extremo bajo para no quedarse corto.
 */
export const CARACTERES_POR_TOKEN = 3;

/**
 * Tokens de una página de PDF enviada como archivo: Claude recibe el texto y
 * una imagen de cada página. Unos 1.600 de la imagen más el texto de una página
 * densa, redondeado hacia arriba.
 */
export const TOKENS_POR_PAGINA_PDF = 3_000;

/** Tokens de una imagen: Claude reduce las grandes a ~1,15 megapíxeles. */
export const TOKENS_POR_IMAGEN = 1_600;

/**
 * Lo mínimo que se deja de cada documento al repartir el presupuesto. Si ni
 * eso cabe, el expediente se rechaza: una muestra más corta no sirve para
 * evaluar.
 */
export const MIN_TOKENS_POR_DOCUMENTO = 2_000;

export class ExpedienteDemasiadoGrandeError extends Error {}

/**
 * Si el proveedor rechazó la petición porque el prompt no cabe en la ventana
 * de contexto, devuelve un `ExpedienteDemasiadoGrandeError` con un mensaje
 * legible. Reintentar no sirve: el expediente seguiría igual de grande.
 */
export function errorDeContexto(err: unknown, uso: string): ExpedienteDemasiadoGrandeError | null {
  const mensaje = err instanceof Error ? err.message : String(err);
  if (!/context window|prompt is too long|maximum input tokens|context length/i.test(mensaje)) return null;
  return new ExpedienteDemasiadoGrandeError(
    `El expediente no cabe en ${uso}: los documentos superan lo que el modelo puede leer de una vez. ` +
      `Quita o divide los archivos más pesados y vuelve a intentarlo.`,
  );
}

const formatoNumero = (n: number) => n.toLocaleString("es-CO");

export const estimarTokens = (texto: string) => Math.ceil(texto.length / CARACTERES_POR_TOKEN);

/** Corta un texto largo en el último salto de línea antes del límite. */
export function recortarTexto(texto: string, max = MAX_CARACTERES_TEXTO): string {
  if (texto.length <= max) return texto;
  const salto = texto.lastIndexOf("\n", max);
  const corte = salto > max / 2 ? salto : max;
  const lineas = texto.split("\n").length;
  const lineasMostradas = texto.slice(0, corte).split("\n").length;
  return (
    `${texto.slice(0, corte)}\n` +
    `[Documento recortado: se muestran ${formatoNumero(lineasMostradas)} de ${formatoNumero(lineas)} líneas ` +
    `(${formatoNumero(corte)} de ${formatoNumero(texto.length)} caracteres). ` +
    `Evalúalo con esta muestra y no supongas el contenido del resto.]`
  );
}

/**
 * Resume un CSV: filas, columnas y una muestra de las primeras filas. El
 * modelo necesita saber qué datos trae el archivo, no leer cada registro.
 */
export function resumirCsv(texto: string, filasMuestra = FILAS_MUESTRA_CSV): string {
  const lineas = texto.replace(/\r\n?/g, "\n").split("\n");
  while (lineas.length > 0 && lineas.at(-1)!.trim() === "") lineas.pop();
  const [encabezado = "", ...filas] = lineas;
  if (filas.length <= filasMuestra) return recortarTexto(lineas.join("\n"));

  const separador = [",", ";", "\t"].reduce((a, b) => (encabezado.split(b).length > encabezado.split(a).length ? b : a));
  const columnas = encabezado.split(separador).map((c) => c.trim().replace(/^"|"$/g, ""));
  const muestra = [encabezado, ...filas.slice(0, filasMuestra)].join("\n");
  return (
    `[Resumen del CSV: ${formatoNumero(filas.length)} filas de datos y ${columnas.length} columnas ` +
    `(${columnas.join(", ")}). Se muestran el encabezado y las primeras ${filasMuestra} filas. ` +
    `No supongas el contenido de las filas restantes.]\n` +
    recortarTexto(muestra)
  );
}

const esCsv = (doc: DocumentoEntrada) =>
  doc.mimeType === "text/csv" || doc.nombre.toLowerCase().endsWith(".csv");

const esPdf = (doc: DocumentoEntrada) => doc.mimeType === "application/pdf";
const esImagen = (doc: DocumentoEntrada) => doc.mimeType.startsWith("image/");

const NO_LEGIBLE = "[El sistema aún no puede leer este formato. Trátalo como presente pero no verificable.]";
const DANADO = "[El archivo está dañado o no se pudo leer. Trátalo como presente pero no verificable.]";
const ESCANEADO_SIN_ARCHIVO =
  "[PDF escaneado: no trae texto y este modelo no lee imágenes de PDF. Trátalo como presente pero no verificable.]";
const AVISO_TEXTO_PDF =
  "[Se envía el texto extraído del PDF, no el archivo: firmas, sellos, planos e imágenes no son visibles. " +
  "No des por faltante una firma o un sello solo porque no aparece en este texto.]";

/**
 * Cómo puede ir un documento al modelo. Se arma una vez y el presupuesto
 * decide después si un PDF va como archivo o como texto, y cuánto texto cabe.
 */
type Pieza = {
  doc: DocumentoEntrada;
  /** Páginas del PDF (0 si no es PDF). */
  paginas: number;
  /** Tokens del documento como archivo, si puede ir así. */
  tokensArchivo: number | null;
  /** Texto completo (resumen en un CSV) o null si no hay texto que mandar. */
  texto: string | null;
  /** Tope de caracteres del formato, antes de repartir el presupuesto. */
  maxCaracteres: number;
  /** Lo que se manda si no hay ni archivo ni texto. */
  aviso: string | null;
  modo: "archivo" | "texto" | "aviso";
  /** Tope de caracteres que deja el reparto del presupuesto. */
  topeReparto: number;
};

/** Lee el documento y arma su pieza. Un archivo dañado se marca, no tumba el expediente. */
async function armarPieza(doc: DocumentoEntrada, presupuesto: Presupuesto): Promise<Pieza> {
  const base = {
    doc,
    paginas: 0,
    tokensArchivo: null,
    texto: null,
    maxCaracteres: MAX_CARACTERES_TEXTO,
    aviso: null,
    modo: "aviso" as const,
    topeReparto: Infinity,
  };
  try {
    if (esImagen(doc)) return { ...base, tokensArchivo: TOKENS_POR_IMAGEN, modo: "archivo" };
    if (esPdf(doc)) {
      const { paginas, texto } = await leerPdf(doc.contenido);
      const pieza = { ...base, paginas, texto, maxCaracteres: MAX_CARACTERES_OFFICE };
      if (presupuesto.pdfComoArchivo) return { ...pieza, tokensArchivo: paginas * TOKENS_POR_PAGINA_PDF, modo: "archivo" };
      return texto ? { ...pieza, modo: "texto" } : { ...pieza, aviso: ESCANEADO_SIN_ARCHIVO };
    }
    if (esCsv(doc)) return { ...base, texto: resumirCsv(new TextDecoder().decode(doc.contenido)), modo: "texto" };
    if (doc.mimeType.startsWith("text/") || doc.mimeType === "application/json") {
      return { ...base, texto: new TextDecoder().decode(doc.contenido), modo: "texto" };
    }
    if (doc.mimeType === MIME_WORD) {
      return { ...base, texto: await textoDeWord(doc.contenido), maxCaracteres: MAX_CARACTERES_OFFICE, modo: "texto" };
    }
    if (doc.mimeType === MIME_EXCEL) {
      return { ...base, texto: textoDeExcel(doc.contenido), maxCaracteres: MAX_CARACTERES_OFFICE, modo: "texto" };
    }
    return { ...base, aviso: NO_LEGIBLE };
  } catch (err) {
    console.error(`partes-documento: no se pudo leer ${doc.nombre}:`, err);
    // Un PDF que pdf.js no abre puede leerlo el modelo: se manda como archivo.
    if (esPdf(doc) && presupuesto.pdfComoArchivo) {
      // Sin páginas no hay cómo medirlo: se estima por peso (~100 KB por página).
      const paginas = Math.max(1, Math.ceil(doc.contenido.byteLength / 100_000));
      return { ...base, paginas, tokensArchivo: paginas * TOKENS_POR_PAGINA_PDF, modo: "archivo" };
    }
    return { ...base, aviso: DANADO };
  }
}

const caracteresDe = (p: Pieza) => Math.min(p.texto?.length ?? 0, p.maxCaracteres, p.topeReparto);

function tokensDe(p: Pieza): number {
  if (p.modo === "archivo") return p.tokensArchivo ?? 0;
  if (p.modo === "texto") return Math.ceil(caracteresDe(p) / CARACTERES_POR_TOKEN);
  return estimarTokens(p.aviso ?? "");
}

const enArchivo = (piezas: Pieza[]) => piezas.filter((p) => p.modo === "archivo");
const sumar = (piezas: Pieza[], f: (p: Pieza) => number) => piezas.reduce((acc, p) => acc + f(p), 0);

/**
 * Ajusta el expediente al presupuesto, en este orden:
 * 1. Los PDF más pesados pasan de archivo a texto extraído (mucho más barato
 *    por página) hasta que caben los tokens, las páginas y los bytes.
 * 2. Si el texto aún no cabe, se reparte: los documentos cortos van completos
 *    y los largos se recortan todos al mismo tope.
 * Lanza `ExpedienteDemasiadoGrandeError` si ni así cabe, antes de llamar al modelo.
 */
function ajustar(piezas: Pieza[], presupuesto: Presupuesto, uso: string): void {
  const excede = () =>
    sumar(piezas, tokensDe) > presupuesto.maxTokens ||
    sumar(enArchivo(piezas), (p) => p.paginas) > presupuesto.maxPaginasArchivo ||
    sumar(enArchivo(piezas), (p) => p.doc.contenido.byteLength) > presupuesto.maxBytesArchivo;

  while (excede()) {
    const pdf = enArchivo(piezas)
      .filter((p) => p.texto)
      .sort((a, b) => (b.tokensArchivo ?? 0) - (a.tokensArchivo ?? 0))[0];
    if (!pdf) break;
    pdf.modo = "texto";
  }

  const archivos = enArchivo(piezas);
  const paginas = sumar(archivos, (p) => p.paginas);
  const bytes = sumar(archivos, (p) => p.doc.contenido.byteLength);
  if (paginas > presupuesto.maxPaginasArchivo || bytes > presupuesto.maxBytesArchivo) {
    throw new ExpedienteDemasiadoGrandeError(
      `El expediente no cabe en ${uso}: los PDF escaneados o imágenes suman ${formatoNumero(paginas)} páginas ` +
        `y ${(bytes / 1024 / 1024).toFixed(1)} MB, y el máximo es ${formatoNumero(presupuesto.maxPaginasArchivo)} páginas ` +
        `y ${(presupuesto.maxBytesArchivo / 1024 / 1024).toFixed(0)} MB. Divide o comprime ${masPesados(archivos, (p) => p.doc.contenido.byteLength)}.`,
    );
  }

  const textos = piezas.filter((p) => p.modo === "texto");
  const disponible = presupuesto.maxTokens - sumar(piezas.filter((p) => p.modo !== "texto"), tokensDe);
  if (sumar(textos, tokensDe) <= disponible) return;

  // Reparto parejo: el tope que hace que la suma de min(tokens, tope) quepa.
  const ordenados = [...textos].sort((a, b) => tokensDe(a) - tokensDe(b));
  let restante = disponible;
  let tope = 0;
  for (const [i, p] of ordenados.entries()) {
    const parejo = Math.floor(restante / (ordenados.length - i));
    if (tokensDe(p) > parejo) {
      tope = parejo;
      break;
    }
    restante -= tokensDe(p);
  }
  if (tope < MIN_TOKENS_POR_DOCUMENTO) {
    throw new ExpedienteDemasiadoGrandeError(
      `El expediente no cabe en ${uso}: sus documentos suman unos ${formatoNumero(sumar(piezas, tokensDe))} tokens ` +
        `y el modelo admite ${formatoNumero(presupuesto.maxTokens)}. Quita o divide ${masPesados(piezas, tokensDe)}.`,
    );
  }
  for (const p of textos) p.topeReparto = tope * CARACTERES_POR_TOKEN;
}

/** Nombres de los tres documentos más pesados según `medida`, para el mensaje de error. */
function masPesados(piezas: Pieza[], medida: (p: Pieza) => number): string {
  return [...piezas]
    .sort((a, b) => medida(b) - medida(a))
    .slice(0, 3)
    .map((p) => p.doc.nombre)
    .join(", ");
}

function partesDePieza(p: Pieza): Array<TextPart | FilePart> {
  const { doc } = p;
  const detalle = p.paginas ? `, ${formatoNumero(p.paginas)} páginas` : "";
  const encabezado: TextPart = { type: "text", text: `--- Documento: ${doc.nombre} (${doc.mimeType}${detalle}) ---` };
  if (p.modo === "archivo") {
    return [encabezado, { type: "file", data: doc.contenido, mediaType: doc.mimeType, filename: doc.nombre }];
  }
  if (p.modo === "texto" && p.texto) {
    const texto = recortarTexto(p.texto, Math.min(p.maxCaracteres, p.topeReparto));
    return [encabezado, { type: "text", text: esPdf(doc) ? `${AVISO_TEXTO_PDF}\n${texto}` : texto }];
  }
  return [encabezado, { type: "text", text: p.aviso ?? NO_LEGIBLE }];
}

/**
 * Todas las partes del expediente, en el orden de los documentos, ajustadas al
 * presupuesto del modelo. Cada documento lleva un encabezado con su nombre
 * exacto para que el modelo pueda citarlo.
 */
export async function partesDeExpediente(
  documentos: DocumentoEntrada[],
  presupuesto: Presupuesto,
  uso: string,
): Promise<Array<TextPart | FilePart>> {
  const piezas = await Promise.all(documentos.map((d) => armarPieza(d, presupuesto)));
  ajustar(piezas, presupuesto, uso);
  return piezas.flatMap(partesDePieza);
}
