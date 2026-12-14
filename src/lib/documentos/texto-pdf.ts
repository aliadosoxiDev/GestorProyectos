import "server-only";
import { extractText, getDocumentProxy } from "unpdf";

/**
 * Letras y dígitos por página por debajo de los cuales un PDF se trata como
 * escaneado: sin OCR, su texto no sirve y hay que mandarlo como archivo.
 */
export const MIN_CARACTERES_UTILES_POR_PAGINA = 100;

/** Letras y dígitos de cualquier alfabeto: lo que aporta señal. */
export function caracteresUtiles(texto: string): number {
  return texto.replace(/[^\p{L}\p{N}]/gu, "").length;
}

export type LecturaPdf = {
  paginas: number;
  /** Texto con un marcador por página, o null si el PDF es escaneado. */
  texto: string | null;
};

/**
 * Páginas y texto de un PDF. El texto lleva `[Página N]` al inicio de cada
 * página para que el modelo pueda citarla aunque no vea el archivo.
 */
export async function leerPdf(contenido: Uint8Array): Promise<LecturaPdf> {
  const paginas = await paginasPdf(contenido);
  const totalPages = paginas.length;
  const utiles = paginas.reduce((acc, p) => acc + caracteresUtiles(p), 0);
  if (utiles < MIN_CARACTERES_UTILES_POR_PAGINA * totalPages) return { paginas: totalPages, texto: null };
  const texto = paginas.map((p, i) => `[Página ${i + 1}]\n${p.trim()}`).join("\n\n");
  return { paginas: totalPages, texto };
}

/** Mantiene las páginas separadas para buscar y citar incluso en PDF mixtos. */
export async function paginasPdf(contenido: Uint8Array): Promise<string[]> {
  // pdf.js se queda con el buffer que recibe: se le pasa una copia porque el
  // original puede ir al modelo como archivo.
  const pdf = await getDocumentProxy(contenido.slice(), { maxImageSize: 16_777_216 });
  try {
    const { text } = await extractText(pdf);
    return text as string[];
  } finally {
    await pdf.loadingTask.destroy();
  }
}
