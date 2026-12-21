import "server-only";
import mammoth from "mammoth";
import { extractImages, getDocumentProxy } from "unpdf";
import { Util } from "unpdf/pdfjs";
import * as XLSX from "xlsx";
import { recortarHtml } from "@/lib/documentos/recortar-html";
import { esHojaDeCalculo } from "@/lib/hojas-calculo";
import { MIME_WORD } from "@/lib/documentos/texto-office";
import { cuerpoMiniaturaDocx } from "@/lib/documentos/vista-docx";
import { descargarDocumento, esRutaExterna, rutaMiniatura, subirArchivo } from "@/lib/storage";
import { decodificarTexto } from "@/lib/texto";
import { leerTexto } from "./indice";
import type { DocumentoReferencia } from "./referencia";
import { ES_IMAGEN, ES_TEXTO, escapar, extensionDe } from "./vista-original";

const ANCHO_MINIATURA = 720;
const ALTO_PDF_MAX = 1100;
const MAX_FILAS_MINIATURA = 24;
const MAX_COLUMNAS_MINIATURA = 10;
const MAX_IMAGEN_BYTES = 2_500_000;
/** De un Word basta el comienzo: la tarjeta muestra unos 180 px de la primera página. */
const MAX_HTML_WORD = 12_000;
const MAX_IMAGENES_WORD = 2;
const MAX_IMAGEN_WORD_BYTES = 400_000;

/** Las imágenes van incrustadas: una URL firmada vencería antes que la caché de la miniatura. */
const CSP_MINIATURA = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'";

const MIME_POR_EXTENSION: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

function respuestaMiniatura(html: string, inmutable = false) {
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": CSP_MINIATURA,
      "Cache-Control": inmutable ? "private, max-age=604800, immutable" : "private, max-age=3600",
    },
  });
}

function acotarHojaMiniatura(hoja: XLSX.WorkSheet) {
  if (!hoja["!ref"]) return;
  const rango = XLSX.utils.decode_range(hoja["!ref"]);
  rango.e.r = Math.min(rango.e.r, rango.s.r + MAX_FILAS_MINIATURA - 1);
  rango.e.c = Math.min(rango.e.c, rango.s.c + MAX_COLUMNAS_MINIATURA - 1);
  hoja["!ref"] = XLSX.utils.encode_range(rango);
}

function htmlDeExcelMiniatura(bytes: Uint8Array) {
  const libro = XLSX.read(bytes, { type: "array", sheetRows: MAX_FILAS_MINIATURA });
  const visible = libro.SheetNames.find(
    (nombre) => libro.Workbook?.Sheets?.find((s) => s.name === nombre)?.Hidden !== 1,
  );
  if (!visible) return "<p>Hoja vacía.</p>";
  const hoja = libro.Sheets[visible];
  acotarHojaMiniatura(hoja);
  return XLSX.utils.sheet_to_html(hoja, { header: "", footer: "" });
}

function htmlDeCsvMiniatura(bytes: Uint8Array) {
  const texto = decodificarTexto(bytes);
  const libro = XLSX.read(texto, { type: "string", sheetRows: MAX_FILAS_MINIATURA });
  const nombre = libro.SheetNames[0];
  if (!nombre) return "<p>Archivo vacío.</p>";
  const hoja = libro.Sheets[nombre];
  acotarHojaMiniatura(hoja);
  return XLSX.utils.sheet_to_html(hoja, { header: "", footer: "" });
}

function fontCssDePdf(fontName: string, styles: Record<string, { fontFamily?: string }>) {
  const familia = styles[fontName]?.fontFamily?.toLowerCase() ?? "";
  if (familia.includes("monospace")) return "ui-monospace, SFMono-Regular, Menlo, monospace";
  if (familia.includes("serif") && !familia.includes("sans")) return "Georgia, 'Times New Roman', serif";
  return "system-ui, -apple-system, 'Segoe UI', sans-serif";
}

/**
 * Reconstruye visualmente la primera página de un PDF en HTML puro a 720 px de
 * ancho: si el PDF es escaneado (una imagen cubre la página), muestra el scan
 * limpio; si es digital, posiciona logos/figuras y cada línea de texto.
 */
async function htmlDePdfMiniatura(bytes: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(bytes.slice(), { maxImageSize: 8_388_608 });
  try {
    const page = await pdf.getPage(1);
    try {
      const base = page.getViewport({ scale: 1 });
      const escala = ANCHO_MINIATURA / Math.max(1, base.width);
      const vp = page.getViewport({ scale: escala });
      const alto = Math.min(Math.round(vp.height), ALTO_PDF_MAX);

      const imagenesHtml: string[] = [];
      let esEscaneo = false;
      try {
        const imgs = await extractImages(pdf, 1, { format: "png" });
        for (const img of imgs) {
          if (img.data.byteLength > MAX_IMAGEN_BYTES) continue;
          if (img.width <= 2 && img.height <= 2) continue;
          const [x1, y1] = vp.convertToViewportPoint(img.bounds.x, img.bounds.y);
          const [x2, y2] = vp.convertToViewportPoint(img.bounds.x + img.bounds.width, img.bounds.y + img.bounds.height);
          const left = Math.min(x1, x2);
          const top = Math.min(y1, y2);
          const w = Math.abs(x2 - x1);
          const h = Math.abs(y2 - y1);
          if (w < 8 || h < 8) continue;
          if (w * h > vp.width * vp.height * 0.45) esEscaneo = true;
          const b64 = Buffer.from(img.data).toString("base64");
          imagenesHtml.push(
            `<img alt="" src="data:image/png;base64,${b64}" style="position:absolute;left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;object-fit:fill" />`,
          );
        }
      } catch {
        // Algunos decodificadores de imágenes pueden fallar en PDFs exóticos: seguimos con el texto.
      }

      const textosHtml: string[] = [];
      if (!esEscaneo) {
        const { items, styles } = await page.getTextContent();
        for (const item of items) {
          if (!("str" in item) || !item.str.trim()) continue;
          const tx = Util.transform(vp.transform, item.transform);
          const fontSize = Math.hypot(tx[0], tx[1]);
          if (fontSize < 3) continue;
          const x = tx[4];
          const y = tx[5] - fontSize * 0.88;
          if (y > alto + 20 || y < -30) continue;
          const fontFamily = fontCssDePdf(item.fontName, styles);
          const bold = item.fontName.toLowerCase().includes("bold") ? "font-weight:700;" : "";
          textosHtml.push(
            `<span style="position:absolute;left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;font-size:${fontSize.toFixed(1)}px;line-height:1.15;white-space:pre;font-family:${fontFamily};color:#0f172a;${bold}">${escapar(item.str)}</span>`,
          );
        }
      }

      if (imagenesHtml.length === 0 && textosHtml.length === 0) {
        throw new Error("PDF sin contenido visible en la primera página");
      }

      return `<div class="pagina-pdf" style="position:relative;width:${ANCHO_MINIATURA}px;height:${alto}px;background:#fff;overflow:hidden">${imagenesHtml.join("")}${textosHtml.join("")}</div>`;
    } finally {
      page.cleanup();
    }
  } finally {
    await pdf.loadingTask.destroy();
  }
}

function htmlTablaDesdeMarkdown(lineas: string[]): string {
  const filas = lineas
    .filter((l) => l.trim().startsWith("|"))
    .slice(0, MAX_FILAS_MINIATURA)
    .map((l) =>
      l
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim())
        .filter((c) => c !== "■"),
    )
    .filter((celdas) => celdas.some((c) => c.length > 0));

  if (filas.length === 0) return "";
  const maxCols = Math.min(MAX_COLUMNAS_MINIATURA, Math.max(...filas.map((f) => f.length)));
  const trs = filas
    .map((celdas, idx) => {
      const tag = idx === 0 ? "th" : "td";
      const cols = Array.from({ length: maxCols }, (_, i) => `<${tag}>${escapar(celdas[i] ?? "")}</${tag}>`).join("");
      return `<tr>${cols}</tr>`;
    })
    .join("");
  return `<table>${trs}</table>`;
}

/** Respaldo instantáneo cuando el original no está en Storage o falla la conversión. */
async function miniaturaDesdeTexto(doc: DocumentoReferencia): Promise<string> {
  const ruta = doc.ruta ?? doc.secciones?.[0]?.ruta;
  if (!ruta) {
    return `<div class="documento"><h1>${escapar(doc.titulo)}</h1><p>${escapar(doc.descripcion)}</p></div>`;
  }
  const crudo = await leerTexto(ruta).catch(() => "");
  if (!crudo.trim()) {
    return `<div class="documento"><h1>${escapar(doc.titulo)}</h1><p>${escapar(doc.descripcion)}</p></div>`;
  }

  const lineas = crudo.split(/\r?\n/);
  if (lineas.some((l) => l.trim().startsWith("|"))) {
    const tituloHoja = lineas.find((l) => l.startsWith("## Hoja:"))?.replace("## Hoja:", "").trim();
    const tabla = htmlTablaDesdeMarkdown(lineas);
    if (tabla) {
      return `<div class="hoja">${tituloHoja ? `<h2>${escapar(tituloHoja)}</h2>` : ""}${tabla}</div>`;
    }
  }

  const pagina1 = crudo
    .replace(/^\[Página 1\]\s*/i, "")
    .split(/\n\[Página 2\]/i)[0]
    .slice(0, 2600);
  const parrafos = pagina1
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 28)
    .map((l, i) => (i === 0 ? `<h1>${escapar(l)}</h1>` : `<p>${escapar(l)}</p>`))
    .join("");

  return `<div class="documento">${parrafos || `<h1>${escapar(doc.titulo)}</h1>`}</div>`;
}

function envolverPaginaMiniatura(titulo: string, cuerpo: string) {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${escapar(titulo)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; width: ${ANCHO_MINIATURA}px; background: #ffffff; color: #0f172a; overflow: hidden; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
  .documento { padding: 34px 42px; font-size: 13px; line-height: 1.55; }
  .documento h1 { margin: 0 0 14px; font-size: 20px; line-height: 1.25; color: #0f172a; }
  .documento h2 { margin: 16px 0 8px; font-size: 15px; color: #0f172a; }
  .documento h3 { margin: 12px 0 6px; font-size: 13.5px; color: #0f172a; }
  .documento p { margin: 0 0 9px; color: #1e293b; }
  .documento ul, .documento ol { margin: 0 0 10px; padding-left: 20px; }
  .documento li { margin-bottom: 4px; }
  .documento img { max-width: 100%; max-height: 120px; height: auto; object-fit: contain; margin-bottom: 10px; }
  .documento table { border-collapse: collapse; width: 100%; margin: 10px 0; font-size: 11px; }
  .documento td, .documento th { border: 1px solid #cbd5e1; padding: 5px 7px; vertical-align: top; }
  .documento th { background: #f8fafc; font-weight: 600; text-align: left; }
  .hoja { padding: 14px 16px; font-size: 10.5px; line-height: 1.35; }
  .hoja h2 { margin: 0 0 8px; font-size: 12px; color: #065f46; font-weight: 600; }
  .hoja table { border-collapse: collapse; width: 100%; table-layout: fixed; font-size: 10px; }
  .hoja td, .hoja th { border: 1px solid #cbd5e1; padding: 4px 6px; vertical-align: top; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hoja tr:first-child td, .hoja th { background: #ecfdf5; font-weight: 600; color: #064e3b; }
  .texto-plano { margin: 0; padding: 28px 32px; white-space: pre-wrap; word-break: break-word; font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; color: #1e293b; }
</style></head><body>${cuerpo}</body></html>`;
}

/**
 * Dibuja la primera página real del Word (membrete, logos, colores y tablas) a
 * 720 px de ancho. Si el paquete OOXML no se puede abrir, recurre a `mammoth`
 * recortado al inicio del documento.
 */
async function htmlDeWordMiniatura(bytes: Uint8Array): Promise<string> {
  try {
    return await cuerpoMiniaturaDocx(bytes, { anchoPx: ANCHO_MINIATURA });
  } catch {
    let imagenes = 0;
    const { value } = await mammoth.convertToHtml(
      { buffer: Buffer.from(bytes) },
      {
        convertImage: mammoth.images.imgElement(async (imagen) => {
          if (imagenes >= MAX_IMAGENES_WORD) return { src: "" };
          const datos = await imagen.readAsBuffer();
          if (datos.byteLength > MAX_IMAGEN_WORD_BYTES) return { src: "" };
          imagenes++;
          return { src: `data:${imagen.contentType};base64,${datos.toString("base64")}` };
        }),
      },
    );
    const limpio = recortarHtml(value.replace(/<img [^>]*src=""[^>]*>/g, ""), MAX_HTML_WORD);
    return `<div class="documento">${limpio}</div>`;
  }
}

function htmlDeImagenMiniatura(bytes: Uint8Array, mime: string) {
  const src = `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  return `<div style="width:${ANCHO_MINIATURA}px;height:540px;background:#fff;display:flex;align-items:center;justify-content:center;padding:16px"><img alt="" src="${src}" style="max-width:100%;max-height:100%;object-fit:contain" /></div>`;
}

/**
 * La miniatura dibujada desde el original: Word y Excel desde su formato real,
 * PDF con la página 1 reconstruida (incluyendo escaneos) e imágenes
 * incrustadas. Null si el formato no tiene dibujo propio o la conversión falla:
 * entonces va el respaldo con el texto extraído.
 */
async function miniaturaDesdeOriginal(doc: DocumentoReferencia): Promise<string | null> {
  const { storagePath, mimeType } = doc.subido;
  const ext = extensionDe(doc.archivo);
  const esImagen = mimeType?.startsWith("image/") || ES_IMAGEN.has(ext);
  const esPdf = mimeType === "application/pdf" || ext === ".pdf";
  const esExcel = esHojaDeCalculo(mimeType, doc.archivo);
  const esWord = mimeType === MIME_WORD || ext === ".docx";
  const esCsv = mimeType === "text/csv" || ext === ".csv";
  const esTexto = (mimeType?.startsWith("text/") && !esCsv) || mimeType === "application/json" || ES_TEXTO.has(ext);
  // Sin dibujo propio no vale la pena descargar el original.
  if (!esImagen && !esPdf && !esExcel && !esWord && !esCsv && !esTexto) return null;

  try {
    const bytes = await descargarDocumento(storagePath);

    if (esImagen) {
      const mime = mimeType?.startsWith("image/") ? mimeType : MIME_POR_EXTENSION[ext];
      if (mime && bytes.byteLength <= MAX_IMAGEN_BYTES) return htmlDeImagenMiniatura(bytes, mime);
    } else if (esPdf) {
      return await htmlDePdfMiniatura(bytes);
    } else if (esExcel) {
      return `<div class="hoja">${htmlDeExcelMiniatura(bytes)}</div>`;
    } else if (esCsv) {
      return `<div class="hoja">${htmlDeCsvMiniatura(bytes)}</div>`;
    } else if (esWord) {
      return await htmlDeWordMiniatura(bytes);
    } else if (esTexto) {
      return `<pre class="texto-plano">${escapar(decodificarTexto(bytes).slice(0, 3000))}</pre>`;
    }
  } catch (err) {
    console.warn(`miniatura: usando respaldo de texto para ${doc.id}:`, err);
  }
  return null;
}

/**
 * Vista previa en miniatura a 720 px de ancho para las tarjetas de la
 * biblioteca, con respaldo al texto extraído si el original no está o falla la
 * conversión. La que sale del original se guarda en Storage (`rutaMiniatura`)
 * y las siguientes veces se sirve esa, mucho más liviana, sin volver a descargar el
 * original, que puede pesar decenas de MB. El respaldo con texto no se guarda:
 * el texto puede no estar extraído todavía.
 */
export async function miniaturaOriginal(doc: DocumentoReferencia): Promise<Response> {
  const { storagePath } = doc.subido;
  const pagina = (cuerpo: string, inmutable: boolean) => respuestaMiniatura(envolverPaginaMiniatura(doc.titulo, cuerpo), inmutable);
  const guardada = esRutaExterna(storagePath) ? null : rutaMiniatura(storagePath);
  if (guardada) {
    const cuerpo = await descargarDocumento(guardada).then((bytes) => decodificarTexto(bytes), () => null);
    if (cuerpo) return pagina(cuerpo, true);
  }

  const cuerpo = esRutaExterna(storagePath) ? null : await miniaturaDesdeOriginal(doc);
  if (cuerpo === null) return pagina(await miniaturaDesdeTexto(doc), false);
  if (guardada) {
    await subirArchivo(guardada, new TextEncoder().encode(cuerpo), "text/html; charset=utf-8").catch((err: unknown) =>
      console.warn(`miniatura: no se pudo guardar la de ${doc.id}:`, err),
    );
  }
  return pagina(cuerpo, true);
}
