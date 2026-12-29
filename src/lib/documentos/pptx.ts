import "server-only";
import JSZip from "jszip";
import { dimensionesImagen } from "./imagenes";
import { attr, buscarPrimero, buscarTodos, esElemento, hijo, hijos, leerRelaciones, parsearXml, textoPlano, type ElementoXml } from "./ooxml";

/**
 * Lectura de presentaciones de PowerPoint (.pptx): por diapositiva, en el orden
 * en que se proyectan, sus textos, tablas, gráficos, diagramas, imágenes y notas.
 */

export const MIME_POWERPOINT = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export type BloqueDiapositiva =
  | { tipo: "titulo" | "texto"; texto: string }
  | { tipo: "tabla"; filas: string[][] }
  | { tipo: "grafico"; titulo: string; lineas: string[] }
  /** `ruta` dentro del paquete. `descripcion` es el texto alternativo, si lo tiene. */
  | { tipo: "imagen"; ruta: string; descripcion: string };

export type Diapositiva = { numero: number; oculta: boolean; bloques: BloqueDiapositiva[]; notas: string };

export type Presentacion = { zip: JSZip; diapositivas: Diapositiva[] };

type Relaciones = Awaited<ReturnType<typeof leerRelaciones>>;

async function leerParte(zip: JSZip, ruta: string | undefined): Promise<ElementoXml | undefined> {
  const archivo = ruta ? zip.file(ruta) : null;
  return archivo ? parsearXml(await archivo.async("string")) : undefined;
}

/** Texto de un párrafo, con sus saltos de línea y sin el número de diapositiva. */
function textoParrafo(p: ElementoXml): string {
  return p.hijos
    .filter(esElemento)
    .map((h) => {
      if (h.local === "br") return "\n";
      if (h.local === "fld" && attr(h, "type") === "slidenum") return "";
      return h.local === "r" || h.local === "fld" ? textoPlano(hijo(h, "t")) : "";
    })
    .join("")
    .trim();
}

const textoCuerpo = (cuerpo: ElementoXml | undefined) => hijos(cuerpo, "p").map(textoParrafo).filter(Boolean).join("\n");

const enLinea = (texto: string) => texto.replace(/\s+/g, " ").trim();

/** Los valores que PowerPoint guarda de un gráfico, una línea por serie. El libro de Excel que lleva dentro no se abre. */
function leerGrafico(raiz: ElementoXml): BloqueDiapositiva {
  const puntos = (el: ElementoXml | undefined) =>
    new Map(buscarTodos(el, "pt").map((pt) => [attr(pt, "idx") ?? "", enLinea(textoPlano(hijo(pt, "v")))]));
  const lineas = buscarTodos(raiz, "ser").map((serie, i) => {
    const nombre = enLinea(textoPlano(buscarPrimero(hijo(serie, "tx"), "v"))) || `Serie ${i + 1}`;
    const categorias = puntos(hijo(serie, "cat") ?? hijo(serie, "xVal"));
    const valores = [...puntos(hijo(serie, "val") ?? hijo(serie, "yVal"))];
    return `${nombre}: ${valores.map(([idx, v]) => (categorias.get(idx) ? `${categorias.get(idx)} = ${v}` : v)).join(", ")}`;
  });
  const titulo = buscarTodos(hijo(buscarPrimero(raiz, "chart"), "title"), "t").map(textoPlano).join("");
  return { tipo: "grafico", titulo: enLinea(titulo), lineas };
}

/** Textos de fondo de la plantilla que se repiten en cada diapositiva y no dicen nada. */
const MARCADORES_IGNORADOS = new Set(["sldNum", "dt", "ftr", "hdr"]);

const marcadorDe = (forma: ElementoXml) => attr(buscarPrimero(hijo(forma, "nvSpPr"), "ph"), "type");

async function leerFormas(zip: JSZip, contenedor: ElementoXml | undefined, rels: Relaciones): Promise<BloqueDiapositiva[]> {
  const bloques: BloqueDiapositiva[] = [];
  const agregarImagenes = (el: ElementoXml | undefined, descripcion = "") => {
    for (const blip of buscarTodos(el, "blip")) {
      const rel = rels.get(attr(blip, "r:embed") ?? "");
      if (rel && !rel.externa) bloques.push({ tipo: "imagen", ruta: rel.destino, descripcion: enLinea(descripcion) });
    }
  };

  for (const forma of contenedor?.hijos.filter(esElemento) ?? []) {
    if (forma.local === "grpSp") bloques.push(...(await leerFormas(zip, forma, rels)));
    else if (forma.local === "AlternateContent") {
      // La misma forma dos veces: para PowerPoint reciente y, de respaldo, para el que no la conoce.
      const nueva = await leerFormas(zip, hijo(forma, "Choice"), rels);
      bloques.push(...(nueva.length ? nueva : await leerFormas(zip, hijo(forma, "Fallback"), rels)));
    } else if (forma.local === "sp") {
      const marcador = marcadorDe(forma);
      if (marcador && MARCADORES_IGNORADOS.has(marcador)) continue;
      agregarImagenes(hijo(forma, "spPr"));
      const texto = textoCuerpo(hijo(forma, "txBody"));
      if (texto) bloques.push({ tipo: marcador === "title" || marcador === "ctrTitle" ? "titulo" : "texto", texto });
    } else if (forma.local === "pic") {
      agregarImagenes(forma, attr(hijo(hijo(forma, "nvPicPr"), "cNvPr"), "descr"));
    } else if (forma.local === "graphicFrame") {
      const tabla = buscarPrimero(forma, "tbl");
      const grafico = buscarPrimero(forma, "chart");
      const diagrama = buscarPrimero(forma, "relIds");
      if (tabla) {
        const filas = hijos(tabla, "tr").map((tr) => hijos(tr, "tc").map((tc) => enLinea(textoCuerpo(hijo(tc, "txBody")))));
        if (filas.some((f) => f.some(Boolean))) bloques.push({ tipo: "tabla", filas });
      } else if (grafico) {
        const raiz = await leerParte(zip, rels.get(attr(grafico, "r:id") ?? "")?.destino);
        if (raiz) bloques.push(leerGrafico(raiz));
      } else if (diagrama) {
        const datos = await leerParte(zip, rels.get(attr(diagrama, "r:dm") ?? "")?.destino);
        const texto = buscarTodos(datos, "pt").map((pt) => enLinea(textoCuerpo(hijo(pt, "t")))).filter(Boolean).map((t) => `- ${t}`).join("\n");
        if (texto) bloques.push({ tipo: "texto", texto });
      } else {
        // Un objeto incrustado, como un Excel: se ve por su imagen de respaldo.
        agregarImagenes(forma);
      }
    }
  }
  return bloques;
}

/** Abre un .pptx. Lanza si no es una presentación. */
export async function leerPresentacion(contenido: Uint8Array): Promise<Presentacion> {
  const zip = await JSZip.loadAsync(contenido);
  const principal = "ppt/presentation.xml";
  const raiz = await leerParte(zip, principal);
  if (!raiz) throw new Error("El archivo no es una presentación de PowerPoint");
  const relsPrincipal = await leerRelaciones(zip, principal);

  const diapositivas: Diapositiva[] = [];
  for (const [i, id] of hijos(hijo(raiz, "sldIdLst"), "sldId").entries()) {
    const numero = i + 1;
    // `id` y `r:id` son atributos distintos: solo el segundo apunta al archivo.
    const ruta = relsPrincipal.get(id.atributos["r:id"] ?? "")?.destino;
    const diapositiva = await leerParte(zip, ruta);
    if (!ruta || !diapositiva) {
      diapositivas.push({ numero, oculta: false, bloques: [], notas: "" });
      continue;
    }
    const rels = await leerRelaciones(zip, ruta);
    const cSld = hijo(diapositiva, "cSld");
    const fondo = buscarTodos(hijo(cSld, "bg"), "blip").flatMap((blip): BloqueDiapositiva[] => {
      const rel = rels.get(attr(blip, "r:embed") ?? "");
      return rel && !rel.externa ? [{ tipo: "imagen", ruta: rel.destino, descripcion: "" }] : [];
    });
    const bloques = await leerFormas(zip, hijo(cSld, "spTree"), rels);
    const notas = await leerParte(zip, [...rels.values()].find((r) => r.tipo.endsWith("/notesSlide"))?.destino);
    const cuerpoNotas = buscarTodos(notas, "sp").find((sp) => marcadorDe(sp) === "body");
    diapositivas.push({
      numero,
      oculta: attr(diapositiva, "show") === "0",
      bloques: [...bloques, ...fondo],
      notas: textoCuerpo(hijo(cuerpoNotas, "txBody")),
    });
  }
  return { zip, diapositivas };
}

/** Imágenes que se transcriben por presentación: cada una es una llamada al modelo. */
export const MAX_IMAGENES_TRANSCRITAS = 40;
const IMAGENES_SIMULTANEAS = 4;
/** Límites de Claude por imagen: 10 MB ya en base64 y 8.000 píxeles por lado. */
const MAX_BYTES_IMAGEN = 7_500_000;
const MAX_LADO_IMAGEN = 8_000;
/** Por debajo de este lado, en píxeles, es un ícono o una viñeta. */
const MIN_LADO_IMAGEN = 80;

/** Tipo de la imagen según sus primeros bytes. La extensión puede mentir y la API rechaza el que no corresponde. */
function tipoImagen(bytes: Uint8Array): string | null {
  const inicio = Buffer.from(bytes.subarray(0, 12)).toString("latin1");
  if (inicio.startsWith("\x89PNG")) return "image/png";
  if (inicio.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (inicio.startsWith("GIF8")) return "image/gif";
  return inicio.startsWith("RIFF") && inicio.endsWith("WEBP") ? "image/webp" : null;
}

export type TranscribirImagen = (contenido: Uint8Array, mimeType: string) => Promise<string>;

/** Lo que se escribe de una imagen. `leida` es false si solo se pudo dejar un aviso. */
type LecturaImagen = { texto: string; leida: boolean };

async function leerImagen(zip: JSZip, ruta: string, transcribir: TranscribirImagen | null): Promise<LecturaImagen | null> {
  const aviso = (motivo: string): LecturaImagen => ({ texto: `[Imagen que no se pudo leer: ${motivo}]`, leida: false });
  const bytes = await zip.file(ruta)?.async("uint8array");
  if (!bytes?.byteLength) return null;
  const tipo = tipoImagen(bytes);
  const medidas = dimensionesImagen(bytes);
  if (medidas && Math.min(medidas.ancho, medidas.alto) < MIN_LADO_IMAGEN) return null;
  if (!transcribir) return aviso("no hay transcripción de imágenes disponible");
  if (!tipo) return aviso("su formato no se admite");
  if (bytes.byteLength > MAX_BYTES_IMAGEN) return aviso("pesa demasiado");
  if (medidas && Math.max(medidas.ancho, medidas.alto) > MAX_LADO_IMAGEN) return aviso("es demasiado grande");
  try {
    const texto = (await transcribir(bytes, tipo)).trim();
    return texto ? { texto: `[Imagen transcrita]\n${texto}`, leida: true } : null;
  } catch (err) {
    console.error(`pptx: falló la transcripción de ${ruta}:`, err);
    return aviso("falló la transcripción");
  }
}

/**
 * Texto de una presentación, con `[Página N]` al inicio de cada diapositiva
 * para que se pueda citar como la página de un PDF. Las imágenes se transcriben
 * con `transcribir`: una infografía suele ser una sola imagen. La que se repite,
 * como un logo, se lee solo la primera vez. `texto` es null si no hay nada que
 * leer, aunque haya imágenes que no se pudieron transcribir.
 */
export async function textoDePresentacion(
  contenido: Uint8Array,
  transcribir: TranscribirImagen | null,
): Promise<{ paginas: number; texto: string | null }> {
  const { zip, diapositivas } = await leerPresentacion(contenido);
  const rutas = [...new Set(diapositivas.flatMap((d) => d.bloques.flatMap((b) => (b.tipo === "imagen" ? [b.ruta] : []))))];
  const lecturas = new Map<string, LecturaImagen | null>();
  let transcritas = 0;
  const contar: TranscribirImagen | null = transcribir && ((bytes, tipo) => {
    transcritas++;
    return transcribir(bytes, tipo);
  });
  for (let i = 0; i < rutas.length; i += IMAGENES_SIMULTANEAS) {
    const lote = rutas.slice(i, i + IMAGENES_SIMULTANEAS);
    if (transcritas + lote.length > MAX_IMAGENES_TRANSCRITAS) {
      const aviso = { texto: `[Imagen sin leer: la presentación trae demasiadas y se transcriben hasta ${MAX_IMAGENES_TRANSCRITAS}]`, leida: false };
      for (const ruta of rutas.slice(i)) lecturas.set(ruta, aviso);
      break;
    }
    const leidas = await Promise.all(lote.map((ruta) => leerImagen(zip, ruta, contar)));
    lote.forEach((ruta, j) => lecturas.set(ruta, leidas[j]));
  }

  let hayContenido = false;
  const vistas = new Set<string>();
  const paginas = diapositivas.map((d) => {
    const partes = d.bloques.flatMap((b): string[] => {
      if (b.tipo === "imagen") {
        if (vistas.has(b.ruta)) return [];
        vistas.add(b.ruta);
        const lectura = lecturas.get(b.ruta);
        if (!lectura) return [];
        if (lectura.leida) hayContenido = true;
        return [b.descripcion ? `${lectura.texto}\n[Texto alternativo: ${b.descripcion}]` : lectura.texto];
      }
      hayContenido = true;
      if (b.tipo === "titulo") return [`# ${enLinea(b.texto)}`];
      if (b.tipo === "tabla") return [b.filas.map((f) => `| ${f.join(" | ")} |`).join("\n")];
      if (b.tipo === "grafico") return [[`[Gráfico${b.titulo ? `: ${b.titulo}` : ""}]`, ...b.lineas].join("\n")];
      return [b.texto];
    });
    if (d.notas) {
      hayContenido = true;
      partes.push(`[Notas del orador]\n${d.notas}`);
    }
    return [`[Página ${d.numero}]`, d.oculta ? "[Diapositiva oculta]" : "", partes.join("\n\n")].filter(Boolean).join("\n");
  });
  return { paginas: diapositivas.length, texto: hayContenido ? paginas.join("\n\n") : null };
}
