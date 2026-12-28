import "server-only";
import { setTimeout } from "node:timers/promises";
import { env } from "@/env";

/** Un error del log de LaTeX como lo devuelve el servicio (`services/latex/servicio.py`). */
export type ErrorLatex = { archivo: string | null; linea: number | null; mensaje: string };

/**
 * El servicio respondió, pero el documento no compiló: reintentar lo mismo no
 * lo arregla. Si la fuente la armó la app con texto escapado, el error es
 * nuestro. Si la escribió Hugo (`generarLatex`), él la corrige con los errores.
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

/** Cada cuánto se vuelve a intentar mientras el servicio compila otro documento: lo hace de a uno. */
const ESPERA_OCUPADO_MS = 3_000;

/**
 * Compila con el servicio LaTeX y devuelve el PDF. Si está ocupado espera su
 * turno. Una caída de red lanza un error común para que Inngest reintente.
 */
export async function compilarPdf(archivos: Record<string, string>, principal = "documento.tex", cancelar?: AbortSignal) {
  return (await compilar(archivos, principal, "pdf", cancelar)).bytes;
}

/** Como `compilarPdf`, con lo que se ve mal aunque compile: texto que se sale del margen, letras que faltan. */
export async function compilarPdfConAvisos(archivos: Record<string, string>, cancelar?: AbortSignal) {
  const { bytes, avisos } = await compilar(archivos, "documento.tex", "pdf", cancelar);
  return { bytes, avisos };
}

export const MIME_DOCUMENTO = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** Si quien pidió el documento cancela, `cancelar` corta la espera además del límite de tiempo. */
export async function convertirDocumento(fuente: string, formato: keyof typeof MIME_DOCUMENTO, cancelar?: AbortSignal) {
  return (await compilar({ "documento.tex": fuente }, "documento.tex", formato, cancelar)).bytes;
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

  const limite = AbortSignal.timeout(ESPERA_MS);
  const signal = cancelar ? AbortSignal.any([cancelar, limite]) : limite;
  const pedir = () =>
    fetch(`${env.LATEX_URL}/compilar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.LATEX_TOKEN}` },
      body: JSON.stringify({ principal, archivos, formato }),
      signal,
      cache: "no-store",
    });

  let respuesta: Response;
  try {
    respuesta = await pedir();
    while (respuesta.status === 503) {
      await respuesta.body?.cancel();
      await setTimeout(ESPERA_OCUPADO_MS, undefined, { signal });
      respuesta = await pedir();
    }
  } catch (err) {
    throw new Error(`El compilador LaTeX no responde en ${env.LATEX_URL}: ${err instanceof Error ? err.message : err}`);
  }

  if (respuesta.ok) {
    // Una versión anterior del servicio siempre devuelve PDF.
    if (respuesta.headers.get("content-type")?.split(";")[0] !== MIME_DOCUMENTO[formato]) {
      throw new Error("El compilador devolvió un formato inesperado");
    }
    return { bytes: new Uint8Array(await respuesta.arrayBuffer()), avisos: leerAvisos(respuesta.headers.get("x-latex-avisos")) };
  }
  if (respuesta.status === 422) {
    const cuerpo = (await respuesta.json().catch(() => ({}))) as { errores?: ErrorLatex[] };
    throw new DocumentoNoCompilaError(cuerpo.errores ?? []);
  }
  throw new Error(`El compilador LaTeX respondió ${respuesta.status}: ${(await respuesta.text()).slice(0, 300)}`);
}

/** Una versión anterior del servicio no manda avisos. */
function leerAvisos(encabezado: string | null): string[] {
  try {
    const avisos: unknown = JSON.parse(encabezado ?? "[]");
    return Array.isArray(avisos) ? avisos.filter((a) => typeof a === "string") : [];
  } catch {
    return [];
  }
}
