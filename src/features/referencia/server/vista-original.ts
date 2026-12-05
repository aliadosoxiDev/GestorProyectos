import "server-only";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import { crearUrlDeVista, descargarDocumento } from "@/lib/storage";
import { rutaOriginal } from "../originales";
import type { DocumentoReferencia } from "./referencia";

/** Filas que se muestran por hoja: las hojas con formato llegan a la fila un millón. */
const MAX_FILAS = 2_000;

/** El HTML convertido no corre scripts ni carga nada de fuera: solo sus estilos e imágenes incrustadas. */
const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'";

/**
 * Cómo mostrar el original de un documento de la biblioteca: un PDF lo abre el
 * visor del navegador desde una URL firmada (`redirigir`). Un Excel o un Word
 * se convierte aquí a HTML, porque el navegador no los muestra. Si el original
 * no está en Storage, responde con un aviso que se lee dentro del visor.
 */
export async function vistaOriginal(doc: DocumentoReferencia): Promise<{ redirigir: string } | { respuesta: Response }> {
  const ruta = rutaOriginal(doc);
  try {
    if (ruta.endsWith(".pdf")) return { redirigir: await crearUrlDeVista(ruta) };

    const bytes = await descargarDocumento(ruta);
    const hoja = ruta.endsWith(".xlsx");
    const cuerpo = hoja ? htmlDeExcel(bytes) : (await mammoth.convertToHtml({ buffer: Buffer.from(bytes) })).value;
    return { respuesta: respuestaHtml(paginaHtml(doc.titulo, cuerpo, hoja), 200) };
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
      // Un aviso no se guarda: el original puede subirse en cualquier momento.
      "Cache-Control": status === 200 ? "private, max-age=300" : "no-store",
    },
  });
}

function htmlDeExcel(bytes: Uint8Array) {
  const libro = XLSX.read(bytes, { type: "array" });
  return libro.SheetNames.filter((nombre) => libro.Workbook?.Sheets?.find((s) => s.name === nombre)?.Hidden !== 1)
    .map((nombre) => {
      const hoja = libro.Sheets[nombre];
      if (hoja["!ref"]) {
        const rango = XLSX.utils.decode_range(hoja["!ref"]);
        rango.e.r = Math.min(rango.e.r, rango.s.r + MAX_FILAS - 1);
        hoja["!ref"] = XLSX.utils.encode_range(rango);
      }
      return `<h2>${escapar(nombre)}</h2>${XLSX.utils.sheet_to_html(hoja, { header: "", footer: "" })}`;
    })
    .join("");
}

function escapar(texto: string) {
  return texto.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function paginaHtml(titulo: string, cuerpo: string, hoja: boolean) {
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><title>${escapar(titulo)}</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 16px; font: 12px/1.45 system-ui, sans-serif; color: #1e293b; background: #fff; }
  h2 { margin: 20px 0 8px; font-size: 13px; color: #0f172a; }
  h2:first-child { margin-top: 0; }
  table { border-collapse: collapse; ${hoja ? "" : "width: 100%;"} margin: 8px 0; }
  td, th { border: 1px solid #e2e8f0; padding: 4px 6px; vertical-align: top; ${hoja ? "min-width: 40px; max-width: 420px;" : ""} }
  p { margin: 0 0 8px; }
  img { max-width: 100%; }
</style></head><body>${cuerpo}</body></html>`;
}
