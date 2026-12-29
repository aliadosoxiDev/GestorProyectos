import "server-only";
import type { FilePart, TextPart } from "ai";
import { esImagen, esPdf, type TextoExtraido } from "@/lib/documentos/extraer-texto";
import { MAX_CARACTERES_TEXTO, recortarTexto } from "@/lib/documentos/recortar-texto";
import { esHojaDeCalculo } from "@/lib/hojas-calculo";
import { muestrasExpediente } from "./muestras-expediente";
import { MIME_POWERPOINT } from "@/lib/documentos/pptx";
import { MIME_WORD } from "@/lib/documentos/texto-office";

/**
 * Un documento del expediente con su texto ya extraído. El archivo solo se
 * descarga si va al modelo como archivo (PDF o imagen).
 */
export type DocumentoEntrada = {
  /** En caso de omisión, conservar primero los soportes centrales. */
  prioritario?: boolean;
  categoria?: string;
  nombre: string;
  mimeType: string;
  tamanoBytes: number;
  extraido: TextoExtraido;
  descargar: () => Promise<Uint8Array>;
  /**
   * Si el archivo es un documento de la biblioteca de referencia, su nombre
   * ("Manual Operativo de Obras por Impuestos, versión 6"). No se manda: el
   * agente ya lo recibe por la biblioteca.
   */
  referencia?: string | null;
};

/** Cuánto expediente cabe en una petición al modelo activo (ver `presupuestoExpediente`). */
export type Presupuesto = {
  /** Tokens que pueden ocupar los documentos. */
  maxTokens: number;
  /** En evaluación se admite una muestra menor de los anexos antes de omitirlos. */
  minimoSecundario?: number;
  /** Páginas de PDF que pueden ir como archivo. */
  maxPaginasArchivo: number;
  /** Bytes de PDF e imágenes que pueden ir como archivo. */
  maxBytesArchivo: number;
  /** False si el modelo no lee PDF: siempre recibe el texto extraído. */
  pdfComoArchivo: boolean;
};

/**
 * Un Word, un Excel o el texto de un PDF no tienen tope propio: solo los
 * recorta el reparto del presupuesto. Un documento técnico o un anexo de
 * requisitos de 271 páginas es lo que el evaluador tiene que leer completo, y
 * sus últimas secciones (riesgos, indicadores, requisitos sectoriales) son
 * requisitos.
 */
const SIN_TOPE = Infinity;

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
 * eso cabe, se dejan de leer los documentos más pesados: una muestra más corta
 * no sirve para evaluar.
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

const NO_LEGIBLE = "[El sistema aún no puede leer este formato. Trátalo como presente pero no verificable.]";
const DANADO = "[El archivo está dañado o no se pudo leer. Trátalo como presente pero no verificable.]";
const ESCANEADO_SIN_ARCHIVO =
  "[PDF escaneado: no trae texto y este modelo no lee imágenes de PDF. Trátalo como presente pero no verificable.]";
const OMITIDO =
  "[Documento presente en el expediente pero no leído: no cupo en esta llamada. No lo des por cumplido ni por faltante. " +
  "En los requisitos que dependan de él, di que no se pudo verificar porque el documento no se leyó.]";
const avisoReferencia = (nombre: string) =>
  `[Documento de la biblioteca de referencia (${nombre}), subido al expediente. No se repite aquí: ya lo tienes en la biblioteca. ` +
  "No es un soporte del proyecto: no lo cuentes en documentosSoporte ni como cumplimiento de un requisito.]";
const AVISO_TEXTO_PDF =
  "[Se envía el texto extraído del PDF, no el archivo: firmas, sellos, planos e imágenes no son visibles. " +
  "No des por faltante una firma o un sello solo porque no aparece en este texto.]";

const AVISO_TEXTO_IMAGEN =
  "[Imagen transcrita por OCR: no ves la imagen, solo su texto y una descripción breve de lo que no es texto.]";

/**
 * Cómo puede ir un documento al modelo. Se arma una vez y el presupuesto
 * decide después si un PDF va como archivo o como texto, y cuánto texto cabe.
 */
type Pieza = {
  /** Para planear basta el largo exacto, aunque aún no se haya leído el texto. */
  longitud: number;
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
  /** `omitido`: tenía texto pero no cupo y va solo con un aviso. */
  modo: "archivo" | "texto" | "aviso" | "omitido";
  /** Tope de caracteres que deja el reparto del presupuesto. */
  topeReparto: number;
};

/** Arma la pieza de un documento a partir de su texto ya extraído. */
function armarPieza(doc: DocumentoEntrada, presupuesto: Presupuesto, longitud = doc.extraido.texto?.length ?? 0): Pieza {
  const { estado, paginas, texto } = doc.extraido;
  const base = {
    doc,
    longitud: 0,
    paginas: 0,
    tokensArchivo: null,
    texto: null,
    maxCaracteres: MAX_CARACTERES_TEXTO,
    aviso: null,
    modo: "aviso" as const,
    topeReparto: Infinity,
  };
  if (doc.referencia) return { ...base, aviso: avisoReferencia(doc.referencia) };
  if (esImagen(doc.mimeType)) {
    // Sin lectura de archivos, la transcripción del OCR si la hay.
    if (!presupuesto.pdfComoArchivo) return longitud ? { ...base, texto, longitud, modo: "texto" } : { ...base, aviso: "Imagen sin transcripción disponible." };
    return { ...base, tokensArchivo: TOKENS_POR_IMAGEN, modo: "archivo" };
  }
  if (esPdf(doc.mimeType)) {
    if (estado === "danado") {
      // Un PDF que pdf.js no abre puede leerlo el modelo: se manda como archivo.
      if (!presupuesto.pdfComoArchivo) return { ...base, aviso: DANADO };
      // Sin páginas no hay cómo medirlo: se estima por peso (~100 KB por página).
      const estimadas = Math.max(1, Math.ceil(doc.tamanoBytes / 100_000));
      return { ...base, paginas: estimadas, tokensArchivo: estimadas * TOKENS_POR_PAGINA_PDF, modo: "archivo" };
    }
    const pieza = { ...base, paginas, texto, longitud, maxCaracteres: SIN_TOPE };
    if (presupuesto.pdfComoArchivo) return { ...pieza, tokensArchivo: paginas * TOKENS_POR_PAGINA_PDF, modo: "archivo" };
    return longitud ? { ...pieza, modo: "texto" } : { ...pieza, aviso: ESCANEADO_SIN_ARCHIVO };
  }
  if (estado === "danado") return { ...base, aviso: DANADO };
  if (estado !== "texto" || !longitud) return { ...base, aviso: NO_LEGIBLE };
  const office = doc.mimeType === MIME_WORD || doc.mimeType === MIME_POWERPOINT || esHojaDeCalculo(doc.mimeType);
  return { ...base, texto, longitud, maxCaracteres: office ? SIN_TOPE : MAX_CARACTERES_TEXTO, modo: "texto" };
}

const caracteresDe = (p: Pieza) => Math.min(p.longitud, p.maxCaracteres, p.topeReparto);

function tokensDe(p: Pieza): number {
  if (p.modo === "archivo") return p.tokensArchivo ?? 0;
  if (p.modo === "texto") return Math.ceil(caracteresDe(p) / CARACTERES_POR_TOKEN);
  return estimarTokens(avisoDe(p));
}

const avisoDe = (p: Pieza) => (p.modo === "omitido" ? OMITIDO : (p.aviso ?? NO_LEGIBLE));

const enArchivo = (piezas: Pieza[]) => piezas.filter((p) => p.modo === "archivo");
const sumar = (piezas: Pieza[], f: (p: Pieza) => number) => piezas.reduce((acc, p) => acc + f(p), 0);

/**
 * Ajusta el expediente al presupuesto, en este orden:
 * 1. Los PDF más pesados pasan de archivo a texto extraído (mucho más barato
 *    por página) hasta que caben los tokens, las páginas y los bytes.
 * 2. Si el texto aún no cabe, se reparte: los documentos cortos van completos
 *    y los largos se recortan todos al mismo tope.
 * 3. Si no alcanza el mínimo, se reserva espacio para soportes prioritarios
 *    y se intenta una muestra de los anexos. Si aún no caben, se omiten
 *    primero los anexos grandes y se vuelve a repartir.
 * Lanza `ExpedienteDemasiadoGrandeError` antes de llamar al modelo solo si lo
 * que va como archivo excede los límites, o si ni omitiendo cabe.
 */
function ajustarArchivos(piezas: Pieza[], presupuesto: Presupuesto, uso: string): void {
  const excede = () =>
    sumar(piezas, tokensDe) > presupuesto.maxTokens ||
    sumar(enArchivo(piezas), (p) => p.paginas) > presupuesto.maxPaginasArchivo ||
    sumar(enArchivo(piezas), (p) => p.doc.tamanoBytes) > presupuesto.maxBytesArchivo;

  while (excede()) {
    const pdf = enArchivo(piezas)
      .filter((p) => p.longitud)
      .sort((a, b) => (b.tokensArchivo ?? 0) - (a.tokensArchivo ?? 0))[0];
    if (!pdf) break;
    pdf.modo = "texto";
  }

  const archivos = enArchivo(piezas);
  const paginas = sumar(archivos, (p) => p.paginas);
  const bytes = sumar(archivos, (p) => p.doc.tamanoBytes);
  if (paginas > presupuesto.maxPaginasArchivo || bytes > presupuesto.maxBytesArchivo) {
    throw new ExpedienteDemasiadoGrandeError(
      `El expediente no cabe en ${uso}: los PDF escaneados o imágenes suman ${formatoNumero(paginas)} páginas ` +
        `y ${(bytes / 1024 / 1024).toFixed(1)} MB, y el máximo es ${formatoNumero(presupuesto.maxPaginasArchivo)} páginas ` +
        `y ${(presupuesto.maxBytesArchivo / 1024 / 1024).toFixed(0)} MB. Divide o comprime ${masPesados(archivos, (p) => p.doc.tamanoBytes)}.`,
    );
  }
}

function ajustar(piezas: Pieza[], presupuesto: Presupuesto, uso: string): void {
  ajustarArchivos(piezas, presupuesto, uso);
  for (;;) {
    const textos = piezas.filter((p) => p.modo === "texto");
    const disponible = presupuesto.maxTokens - sumar(piezas.filter((p) => p.modo !== "texto"), tokensDe);
    if (sumar(textos, tokensDe) <= disponible) return;
    const tope = topeParejo(textos, disponible);
    if (tope >= MIN_TOKENS_POR_DOCUMENTO) {
      for (const p of textos) p.topeReparto = tope * CARACTERES_POR_TOKEN;
      return;
    }
    const secundarios = textos.filter((p) => !p.doc.prioritario);
    const minimo = presupuesto.minimoSecundario ?? MIN_TOKENS_POR_DOCUMENTO;
    const principales = textos.filter((p) => p.doc.prioritario);
    const reserva = sumar(principales, (p) => Math.min(tokensDe(p), MIN_TOKENS_POR_DOCUMENTO));
    const muestra = topeParejo(secundarios, disponible - reserva);
    if (secundarios.length && disponible >= reserva && muestra >= minimo) {
      for (const p of secundarios) p.topeReparto = muestra * CARACTERES_POR_TOKEN;
      const resto = topeParejo(principales, disponible - sumar(secundarios, tokensDe));
      for (const p of principales) p.topeReparto = resto * CARACTERES_POR_TOKEN;
      return;
    }
    const candidatos = secundarios.filter((p) => tokensDe(p) >= minimo);
    const masPesado = (candidatos.length ? candidatos : textos).sort((a, b) => tokensDe(b) - tokensDe(a))[0];
    if (!masPesado || disponible < 0) {
      throw new ExpedienteDemasiadoGrandeError(
        `El expediente no cabe en ${uso}: sus documentos suman unos ${formatoNumero(sumar(piezas, tokensDe))} tokens ` +
          `y el modelo admite ${formatoNumero(presupuesto.maxTokens)}. Quita o divide ${masPesados(piezas, tokensDe)}.`,
      );
    }
    masPesado.modo = "omitido";
  }
}

/** El tope que hace que la suma de min(tokens, tope) quepa en `disponible`. */
function topeParejo(textos: Pieza[], disponible: number): number {
  const ordenados = [...textos].sort((a, b) => tokensDe(a) - tokensDe(b));
  let restante = disponible;
  for (const [i, p] of ordenados.entries()) {
    const parejo = Math.floor(restante / (ordenados.length - i));
    if (tokensDe(p) > parejo) return parejo;
    restante -= tokensDe(p);
  }
  return Infinity;
}

/** Calcula el espacio de cada selección antes de leer por lotes.
 * Se conserva una selección de cada soporte, sin descartar los más largos. */
export function limitesParaLotes(documentos: DocumentoEntrada[], presupuesto: Presupuesto, longitudes?: readonly number[]) {
  const piezas = documentos.map((d, i) => armarPieza(d, presupuesto, longitudes?.[i]));
  ajustarArchivos(piezas, presupuesto, "la lectura por lotes");
  const textos = piezas.filter((p) => p.modo === "texto");
  const disponible = presupuesto.maxTokens - sumar(piezas.filter((p) => p.modo !== "texto"), tokensDe);
  const tope = topeParejo(textos, disponible);
  const principales = textos.filter((p) => p.doc.prioritario);
  const anexos = textos.filter((p) => !p.doc.prioritario);
  const reserva = sumar(principales, (p) => Math.min(tokensDe(p), MIN_TOKENS_POR_DOCUMENTO));
  const secundario = topeParejo(anexos, disponible - reserva);
  const priorizar = tope < MIN_TOKENS_POR_DOCUMENTO && anexos.length > 0 && secundario >= 1000;
  return piezas.map((p) => {
    if (p.modo !== "texto") return null;
    const tokens = priorizar ? (p.doc.prioritario ? MIN_TOKENS_POR_DOCUMENTO : secundario) : tope;
    const limite = Math.min(caracteresDe(p), tokens * CARACTERES_POR_TOKEN);
    if (limite < 300 && limite < p.longitud) {
      throw new ExpedienteDemasiadoGrandeError("No hay espacio para reunir las evidencias de todos los soportes en el dictamen.");
    }
    return limite;
  });
}

/** Nombres de los tres documentos más pesados según `medida`, para el mensaje de error. */
function masPesados(piezas: Pieza[], medida: (p: Pieza) => number): string {
  return [...piezas]
    .sort((a, b) => medida(b) - medida(a))
    .slice(0, 3)
    .map((p) => p.doc.nombre)
    .join(", ");
}

function partesDePieza(p: Pieza, contenido: Uint8Array | undefined, muestra?: string): Array<TextPart | FilePart> {
  const { doc } = p;
  const detalle = p.paginas ? `, ${formatoNumero(p.paginas)} páginas` : "";
  const encabezado: TextPart = { type: "text", text: `--- Documento: ${doc.nombre} (${doc.mimeType}${detalle}) ---` };
  if (p.modo === "archivo" && contenido) {
    return [encabezado, { type: "file", data: contenido, mediaType: doc.mimeType, filename: doc.nombre }];
  }
  if (p.modo === "texto" && p.texto) {
    const texto = muestra ?? recortarTexto(p.texto, Math.min(p.maxCaracteres, p.topeReparto));
    const aviso = esPdf(doc.mimeType) ? AVISO_TEXTO_PDF : esImagen(doc.mimeType) ? AVISO_TEXTO_IMAGEN : null;
    return [encabezado, { type: "text", text: aviso ? `${aviso}\n${texto}` : texto }];
  }
  return [encabezado, { type: "text", text: avisoDe(p) }];
}

function cobertura(p: Pieza) {
  if (p.modo === "aviso") return p.doc.referencia ? "referencia" as const : "sin_texto" as const;
  if (p.modo === "texto" && p.texto && (caracteresDe(p) < p.texto.length || /no se transcribieron: el OCR se detiene en la página \d+\.\]$/.test(p.texto))) return "recortado" as const;
  return p.modo;
}

export type ExpedienteArmado = {
  /** En el mismo orden de entrada, incluso si se repite un nombre. */
  cobertura: ReturnType<typeof cobertura>[];
  partes: Array<TextPart | FilePart>;
  /** Nombres de los documentos que no cupieron y van solo con un aviso. */
  omitidos: string[];
};

/**
 * Todas las partes del expediente, en el orden de los documentos, ajustadas al
 * presupuesto del modelo. Descarga solo los PDF e imágenes que van como
 * archivo. Cada documento lleva un encabezado con su nombre exacto para que el
 * modelo pueda citarlo, también los omitidos y los de la biblioteca.
 */
export async function partesDeExpediente(
  documentos: DocumentoEntrada[],
  presupuesto: Presupuesto,
  uso: string,
  consultas: { codigo: string; consulta: string }[] = [],
): Promise<ExpedienteArmado> {
  const piezas = documentos.map((d) => armarPieza(d, presupuesto));
  ajustar(piezas, presupuesto, uso);
  const muestras = muestrasExpediente(piezas.flatMap((p, indice) => {
    const limite = caracteresDe(p);
    return p.modo === "texto" && p.texto && limite < p.texto.length && limite >= 3000
      ? [{ indice, texto: p.texto, limite }] : [];
  }), consultas);
  // Solo se descarga lo que va como archivo: el resto ya tiene su texto.
  const contenidos = await Promise.all(piezas.map((p) => (p.modo === "archivo" ? p.doc.descargar() : undefined)));
  return {
    cobertura: piezas.map(cobertura),
    partes: piezas.flatMap((p, i) => partesDePieza(p, contenidos[i], muestras.get(i))),
    omitidos: piezas.filter((p) => p.modo === "omitido").map((p) => p.doc.nombre),
  };
}
