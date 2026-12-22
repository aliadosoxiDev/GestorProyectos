import "server-only";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import { MIME_CAPA } from "@/lib/capas-mapa";
import { textoDeShapefile } from "@/lib/documentos/texto-shapefile";
import { esHojaDeCalculo } from "@/lib/hojas-calculo";
import { MIME_WORD } from "@/lib/documentos/texto-office";
import { paginaHtmlDocx } from "@/lib/documentos/vista-docx";
import { crearUrlDeVista, descargarDocumento, esRutaExterna } from "@/lib/storage";
import { decodificarTexto } from "@/lib/texto";
import type { DocumentoReferencia } from "./referencia";

/** Filas y columnas máximas por hoja al previsualizar: las hojas con formato llegan a la fila un millón o columna XFD. */
const MAX_FILAS = 2_000;
const MAX_COLUMNAS = 150;

/** El HTML convertido no corre scripts ni carga nada de fuera: solo sus estilos e imágenes incrustadas. */
const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'";

export type ResultadoVista = { redirigir: string } | { respuesta: Response };

export function extensionDe(nombre: string) {
  const i = nombre.lastIndexOf(".");
  return i >= 0 ? nombre.slice(i).toLowerCase() : "";
}

export const ES_IMAGEN = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
export const ES_TEXTO = new Set([".txt", ".md", ".json"]);

/**
 * Prepara la vista previa en el navegador de un archivo en Storage: los PDF e
 * imágenes se abren directo desde una URL firmada (`redirigir`), y los Word,
 * Excel, CSV o textos se convierten aquí a HTML seguro dentro de un `iframe`.
 */
export async function vistaArchivoStorage({
  storagePath,
  titulo,
  nombre,
  mimeType,
}: {
  storagePath: string;
  titulo: string;
  nombre: string;
  mimeType?: string;
}): Promise<ResultadoVista> {
  const ext = extensionDe(nombre);
  if (mimeType === "application/pdf" || ext === ".pdf") {
    return { redirigir: await crearUrlDeVista(storagePath) };
  }
  if (mimeType?.startsWith("image/") || ES_IMAGEN.has(ext)) {
    return { redirigir: await crearUrlDeVista(storagePath) };
  }

  const esExcel = esHojaDeCalculo(mimeType, nombre);
  const esWord = mimeType === MIME_WORD || ext === ".docx";
  const esCsv = mimeType === "text/csv" || ext === ".csv";
  const esTexto = (mimeType?.startsWith("text/") && !esCsv) || mimeType === "application/json" || ES_TEXTO.has(ext);

  const esCapa = mimeType === MIME_CAPA;

  if (!esExcel && !esWord && !esCsv && !esTexto && !esCapa) {
    return { respuesta: avisoVista("Este formato no se puede previsualizar aquí. Descárgalo para abrirlo.", 415) };
  }

  const bytes = await descargarDocumento(storagePath);
  if (esExcel) {
    return { respuesta: respuestaHtml(paginaHtml(titulo, htmlDeExcel(bytes), true), 200) };
  }
  if (esCsv) {
    return { respuesta: respuestaHtml(paginaHtml(titulo, htmlDeCsv(bytes), true), 200) };
  }
  if (esTexto || esCapa) {
    // De una capa de mapa se muestra el resumen: qué dibuja, cuánto mide, dónde queda y sus atributos.
    const texto = esCapa ? await textoDeShapefile(bytes) : decodificarTexto(bytes);
    return { respuesta: respuestaHtml(paginaHtml(titulo, `<pre class="texto-plano">${escapar(texto)}</pre>`, false), 200) };
  }

  try {
    return { respuesta: respuestaHtml(await paginaHtmlDocx(bytes, { titulo }), 200) };
  } catch (err) {
    console.warn("vista-original: usando respaldo mammoth para .docx:", err);
    const { value } = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) });
    return { respuesta: respuestaHtml(paginaHtml(titulo, value, false), 200) };
  }
}

/**
 * Cómo mostrar el original de un documento de la biblioteca: si el original
 * no está en Storage, responde con un aviso que se lee dentro del visor.
 */
export async function vistaOriginal(doc: DocumentoReferencia): Promise<ResultadoVista> {
  if (esRutaExterna(doc.subido.storagePath) && doc.sincronizacion?.origenUrl) {
    return { redirigir: doc.sincronizacion.origenUrl };
  }
  try {
    return await vistaArchivoStorage({
      storagePath: doc.subido.storagePath,
      titulo: doc.titulo,
      nombre: doc.archivo,
      mimeType: doc.subido.mimeType,
    });
  } catch (e) {
    console.error("referencia: no se pudo preparar la vista del original:", e);
    return { respuesta: avisoVista("El archivo original todavía no está disponible.", 404) };
  }
}

/** Página con un solo mensaje centrado, para mostrar dentro del visor. */
export function avisoVista(mensaje: string, status: number) {
  return respuestaHtml(
    `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"></head><body style="margin:0;display:grid;place-items:center;height:100vh;font:13px system-ui,sans-serif;color:#64748b">${escapar(mensaje)}</body></html>`,
    status,
  );
}

function respuestaHtml(html: string, status: number) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": CSP,
      // Un aviso no se guarda: el archivo puede subirse o reintentarse en cualquier momento.
      "Cache-Control": status === 200 ? "private, max-age=86400" : "no-store",
    },
  });
}

function acotarHoja(hoja: XLSX.WorkSheet) {
  if (!hoja["!ref"]) return;
  const rango = XLSX.utils.decode_range(hoja["!ref"]);
  rango.e.r = Math.min(rango.e.r, rango.s.r + MAX_FILAS - 1);
  rango.e.c = Math.min(rango.e.c, rango.s.c + MAX_COLUMNAS - 1);
  hoja["!ref"] = XLSX.utils.encode_range(rango);
}

function htmlDeExcel(bytes: Uint8Array) {
  const libro = XLSX.read(bytes, { type: "array", sheetRows: MAX_FILAS });
  return libro.SheetNames.filter((nombre) => libro.Workbook?.Sheets?.find((s) => s.name === nombre)?.Hidden !== 1)
    .map((nombre) => {
      const hoja = libro.Sheets[nombre];
      acotarHoja(hoja);
      return `<h2>${escapar(nombre)}</h2><div class="tabla-wrap">${XLSX.utils.sheet_to_html(hoja, { header: "", footer: "" })}</div>`;
    })
    .join("");
}

function htmlDeCsv(bytes: Uint8Array) {
  const texto = decodificarTexto(bytes);
  const libro = XLSX.read(texto, { type: "string", sheetRows: MAX_FILAS });
  const nombre = libro.SheetNames[0];
  if (!nombre) return "<p>Archivo vacío.</p>";
  const hoja = libro.Sheets[nombre];
  acotarHoja(hoja);
  return `<div class="tabla-wrap">${XLSX.utils.sheet_to_html(hoja, { header: "", footer: "" })}</div>`;
}

export function escapar(texto: string) {
  return texto.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function paginaHtml(titulo: string, cuerpo: string, hoja: boolean) {
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><title>${escapar(titulo)}</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: ${hoja ? "16px" : "24px 28px"}; font: 13px/1.55 system-ui, sans-serif; color: #1e293b; background: #fff; }
  .contenido { ${hoja ? "" : "max-width: 820px; margin: 0 auto;"} }
  h1 { margin: 0 0 12px; font-size: 18px; color: #0f172a; }
  h2 { margin: 20px 0 8px; font-size: 14px; color: #0f172a; }
  h3 { margin: 16px 0 6px; font-size: 13px; color: #0f172a; }
  h2:first-child { margin-top: 0; }
  .tabla-wrap { overflow-x: auto; margin: 8px 0 16px; }
  table { border-collapse: collapse; ${hoja ? "" : "width: 100%;"} margin: 8px 0; font-size: 12px; }
  td, th { border: 1px solid #e2e8f0; padding: 5px 8px; vertical-align: top; ${hoja ? "min-width: 40px; max-width: 420px;" : ""} }
  th { background: #f8fafc; font-weight: 600; text-align: left; }
  p { margin: 0 0 10px; }
  ul, ol { margin: 0 0 10px; padding-left: 22px; }
  li { margin-bottom: 4px; }
  img { max-width: 100%; height: auto; }
  .texto-plano { margin: 0; white-space: pre-wrap; word-break: break-word; font: 12.5px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; color: #1e293b; }
</style></head><body><div class="contenido">${cuerpo}</div></body></html>`;
}
