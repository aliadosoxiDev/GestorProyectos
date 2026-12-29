import "server-only";
import { anthropic } from "@ai-sdk/anthropic";
import { generateText } from "ai";
import { env } from "@/env";

/**
 * OCR de PDF escaneados e imágenes con Claude, para los proveedores que no
 * leen archivos (DeepSeek, worker local). El texto se guarda con el resto de
 * extracciones, así cada documento se transcribe una sola vez.
 */
export const MODELO_OCR = "claude-haiku-5-5";

/** Páginas que se transcriben por llamada: caben de sobra en la salida. */
const PAGINAS_POR_TRAMO = 20;
/** Páginas que se transcriben como máximo de un PDF. El resto se omite con un aviso. */
export const MAX_PAGINAS_OCR = 100;
/** Tramos de un mismo PDF que se piden a la vez. */
const TRAMOS_SIMULTANEOS = 3;

const INSTRUCCIONES = `Transcribes documentos escaneados para que otro modelo, que no ve imágenes, pueda leerlos.

- Copia el texto tal como está, en su idioma, sin resumir, corregir ni comentar.
- Las tablas van en Markdown, con sus encabezados y cifras exactas.
- Lo que no es texto va entre corchetes y en una línea: [Firma], [Sello: Alcaldía de Mocoa], [Logo], [Foto de una vía destapada], [Plano], [Ilegible].
- Responde solo con la transcripción.`;

/** True si hay con qué transcribir, sin importar el proveedor activo. */
export const hayLlaveOcr = () => Boolean(env.ANTHROPIC_API_KEY);

/** True si hay llave de Anthropic para el OCR y el proveedor activo no lee archivos. */
export function ocrDisponible(): boolean {
  return env.IA_PROVEEDOR !== "anthropic" && hayLlaveOcr();
}

/** Transcribe un tramo de páginas de un PDF, cada una con su marcador `[Página N]`. */
async function transcribirTramo(contenido: Uint8Array, desde: number, hasta: number): Promise<string> {
  const { text, finishReason } = await generateText({
    model: anthropic(MODELO_OCR),
    instructions: INSTRUCCIONES,
    messages: [
      {
        role: "user",
        content: [
          // El mismo PDF va en cada tramo: el caché abarata las relecturas.
          { type: "file", data: contenido, mediaType: "application/pdf", providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } },
          {
            type: "text",
            text:
              `Transcribe solo las páginas ${desde} a ${hasta}. ` +
              "Empieza cada página con una línea que diga [Página N], con su número en el PDF.",
          },
        ],
      },
    ],
    maxOutputTokens: 32_000,
    telemetry: { functionId: "ocr-pdf" },
  });
  if (finishReason !== "stop") console.warn(`ocr: el tramo ${desde}-${hasta} terminó con finishReason=${finishReason}`);
  return text.trim();
}

/**
 * Texto de un PDF escaneado, con un marcador por página como el de `leerPdf`.
 * Lanza si el OCR falla: quien llama decide cómo tratarlo.
 */
export async function transcribirPdf(contenido: Uint8Array, paginas: number): Promise<string> {
  const ultima = Math.min(paginas, MAX_PAGINAS_OCR);
  const tramos: [number, number][] = [];
  for (let desde = 1; desde <= ultima; desde += PAGINAS_POR_TRAMO) {
    tramos.push([desde, Math.min(desde + PAGINAS_POR_TRAMO - 1, ultima)]);
  }
  const textos: string[] = [];
  // El primer tramo va solo para escribir el caché del PDF, y los demás lo leen.
  for (let i = 0; i < tramos.length; i += i === 0 ? 1 : TRAMOS_SIMULTANEOS) {
    const lote = i === 0 ? tramos.slice(0, 1) : tramos.slice(i, i + TRAMOS_SIMULTANEOS);
    textos.push(...(await Promise.all(lote.map(([desde, hasta]) => transcribirTramo(contenido, desde, hasta)))));
  }
  const omitidas = paginas - ultima;
  if (omitidas > 0) {
    textos.push(`[Las ${omitidas} páginas siguientes no se transcribieron: el OCR se detiene en la página ${MAX_PAGINAS_OCR}.]`);
  }
  return textos.join("\n\n");
}

/** Texto de una imagen (foto de un documento, captura, plano). Lanza si el OCR falla. */
export async function transcribirImagen(contenido: Uint8Array, mimeType: string): Promise<string> {
  const { text } = await generateText({
    model: anthropic(MODELO_OCR),
    instructions: INSTRUCCIONES,
    messages: [
      {
        role: "user",
        content: [
          { type: "file", data: contenido, mediaType: mimeType },
          { type: "text", text: "Transcribe esta imagen. Si no tiene texto, descríbela en una línea entre corchetes." },
        ],
      },
    ],
    maxOutputTokens: 8_000,
    telemetry: { functionId: "ocr-imagen" },
  });
  return text.trim();
}
