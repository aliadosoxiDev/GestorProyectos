import "server-only";
import { lineasConColumnas } from "./columnas-pdf";
import { getDocumentProxy } from "unpdf";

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

/** Cuántas páginas tiene un PDF, sin leer su texto. */
export async function contarPaginasPdf(contenido: Uint8Array): Promise<number> {
  const pdf = await getDocumentProxy(contenido.slice());
  try {
    return pdf.numPages;
  } finally {
    await pdf.cleanup();
  }
}

/** Mantiene las páginas separadas para buscar y citar incluso en PDF mixtos. */
export async function paginasPdf(contenido: Uint8Array): Promise<string[]> {
  // pdf.js se queda con el buffer que recibe: se le pasa una copia porque el
  // original puede ir al modelo como archivo.
  const pdf = await getDocumentProxy(contenido.slice(), { maxImageSize: 16_777_216 });
  try {
    const paginas: string[] = [];
    for (let numero = 1; numero <= pdf.numPages; numero++) {
      const pagina = await pdf.getPage(numero);
      const { items } = await pagina.getTextContent();
      const trozos = items.filter((item) => "str" in item);
      // En texto girado las coordenadas horizontales no representan columnas.
      const girado = pagina.rotate || trozos.some((t) => Math.abs(t.transform[1]) > Math.abs(t.transform[0]));
      paginas.push(girado
        ? trozos.map((t) => t.str + (t.hasEOL ? "\n" : " ")).join("")
        : lineasConColumnas(trozos).join("\n"));
      pagina.cleanup();
    }
    return paginas;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
