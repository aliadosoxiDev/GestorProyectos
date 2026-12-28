import "server-only";
import { getDocumentProxy } from "unpdf";

/** Un texto del PDF con su caja en puntos: `y` es la línea base. */
export type CajaTexto = { texto: string; x: number; y: number; ancho: number; alto: number };

/** Lo que sube una mayúscula sobre la línea base, como parte del tamaño de la letra. */
const ALTO_MAYUSCULA = 0.7;
/** Un roce de letras vecinas no es un texto montado. */
const MIN_ANCHO_PT = 3;
const MIN_PARTE_ALTO = 0.3;

/** Pares de textos que ocupan el mismo sitio, sin repetir y como mucho `maximo`. */
export function textosMontados(cajas: readonly CajaTexto[], maximo = 5): [string, string][] {
  const utiles = cajas.filter((c) => /[\p{L}\p{N}]/u.test(c.texto) && c.ancho > 0);
  const pares: [string, string][] = [];
  for (const [i, a] of utiles.entries()) {
    for (const b of utiles.slice(i + 1)) {
      const ancho = Math.min(a.x + a.ancho, b.x + b.ancho) - Math.max(a.x, b.x);
      if (ancho < MIN_ANCHO_PT) continue;
      const [altoA, altoB] = [a.alto * ALTO_MAYUSCULA, b.alto * ALTO_MAYUSCULA];
      const alto = Math.min(a.y + altoA, b.y + altoB) - Math.max(a.y, b.y);
      if (alto < MIN_PARTE_ALTO * Math.min(altoA, altoB)) continue;
      pares.push([a.texto.trim(), b.texto.trim()]);
      if (pares.length === maximo) return pares;
    }
  }
  return pares;
}

/** Los textos montados de cada página de un PDF. El texto girado no se revisa. */
export async function solapesPdf(contenido: Uint8Array): Promise<{ pagina: number; textos: [string, string] }[]> {
  const pdf = await getDocumentProxy(contenido.slice());
  try {
    const solapes: { pagina: number; textos: [string, string] }[] = [];
    for (let numero = 1; numero <= pdf.numPages && solapes.length < 5; numero++) {
      const pagina = await pdf.getPage(numero);
      const { items } = await pagina.getTextContent();
      const cajas = items.flatMap((item): CajaTexto[] => {
        if (!("str" in item) || Math.abs(item.transform[1]) > 0.01) return [];
        return [{ texto: item.str, x: item.transform[4], y: item.transform[5], ancho: item.width, alto: Math.abs(item.transform[3]) }];
      });
      solapes.push(...textosMontados(cajas, 5 - solapes.length).map((textos) => ({ pagina: numero, textos })));
      pagina.cleanup();
    }
    return solapes;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
