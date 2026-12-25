import "server-only";
import { env } from "@/env";

/** Un error del log de LaTeX como lo devuelve el servicio (`services/latex/servicio.py`). */
export type ErrorLatex = { archivo: string | null; linea: number | null; mensaje: string };

/**
 * El servicio respondió, pero el documento no compiló. Como la fuente la arma
 * la app con texto escapado, es un error nuestro: reintentar no lo arregla.
 */
export class DocumentoNoCompilaError extends Error {
  constructor(readonly errores: ErrorLatex[]) {
    const detalle = errores
      .slice(0, 5)
      .map((e) => `${e.archivo ?? "?"}:${e.linea ?? "?"} ${e.mensaje}`)
      .join(". ");
    super(`El documento no compiló: ${detalle || "sin detalle en el log"}`);
  }
}

/** El servicio no está configurado: reintentar tampoco sirve. */
export class CompiladorNoConfiguradoError extends Error {}

/** Lo que espera el servicio antes de cortar: su límite de compilación es de 90 s y en Render puede estar dormido. */
const ESPERA_MS = 180_000;

/**
 * Compila con el servicio LaTeX y devuelve el PDF. Un 503 (servicio ocupado)
 * o una caída de red lanzan un error común para que Inngest reintente.
 */
export function compilarPdf(archivos: Record<string, string>, principal = "documento.tex", cancelar?: AbortSignal) {
  return compilar(archivos, principal, "pdf", cancelar);
}

export const MIME_DOCUMENTO = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** Si quien pidió el documento cancela, `cancelar` corta la espera además del límite de tiempo. */
export function convertirDocumento(fuente: string, formato: keyof typeof MIME_DOCUMENTO, cancelar?: AbortSignal) {
  return compilar({ "documento.tex": fuente }, "documento.tex", formato, cancelar);
}

/** Cada cuánto se vuelve a despertar el servicio. En Render se duerme a los 15 minutos sin uso. */
const VIGENCIA_DESPIERTO_MS = 10 * 60_000;
let despertadoEn = 0;

/**
 * Despierta el servicio al empezar un turno, sin esperarlo: en Render tarda
 * entre 20 y 60 segundos, los mismos que Hugo se demora escribiendo el documento.
 */
export function despertarCompilador() {
  if (!env.LATEX_URL || Date.now() - despertadoEn < VIGENCIA_DESPIERTO_MS) return;
  despertadoEn = Date.now();
  fetch(`${env.LATEX_URL}/salud`, { signal: AbortSignal.timeout(90_000), cache: "no-store" }).catch(() => {
    // Si no despertó, el siguiente turno vuelve a intentarlo.
    despertadoEn = 0;
  });
}

async function compilar(
  archivos: Record<string, string>,
  principal: string,
  formato: keyof typeof MIME_DOCUMENTO,
  cancelar?: AbortSignal,
) {
  if (!env.LATEX_URL || !env.LATEX_TOKEN) {
    throw new CompiladorNoConfiguradoError("Falta LATEX_URL o LATEX_TOKEN: no hay con qué armar el documento (en local, pnpm latex:start)");
  }

  let respuesta: Response;
  try {
    respuesta = await fetch(`${env.LATEX_URL}/compilar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.LATEX_TOKEN}` },
      body: JSON.stringify({ principal, archivos, formato }),
      signal: cancelar ? AbortSignal.any([cancelar, AbortSignal.timeout(ESPERA_MS)]) : AbortSignal.timeout(ESPERA_MS),
      cache: "no-store",
    });
  } catch (err) {
    throw new Error(`El compilador LaTeX no responde en ${env.LATEX_URL}: ${err instanceof Error ? err.message : err}`);
  }

  if (respuesta.ok) {
    // Una versión anterior del servicio siempre devuelve PDF.
    if (respuesta.headers.get("content-type")?.split(";")[0] !== MIME_DOCUMENTO[formato]) {
      throw new Error("El compilador devolvió un formato inesperado");
    }
    return new Uint8Array(await respuesta.arrayBuffer());
  }
  if (respuesta.status === 422) {
    const cuerpo = (await respuesta.json().catch(() => ({}))) as { errores?: ErrorLatex[] };
    throw new DocumentoNoCompilaError(cuerpo.errores ?? []);
  }
  throw new Error(`El compilador LaTeX respondió ${respuesta.status}: ${(await respuesta.text()).slice(0, 300)}`);
}
