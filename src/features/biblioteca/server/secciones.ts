import "server-only";
import { ANEXOS_1, esAnexo1, partirPorLineasDeInversion } from "@/features/referencia/domain/anexo-1";
import { estimarTokens } from "@/lib/ai/partes-documento";
import { guardarSeccionesBiblioteca, type SeccionParaGuardar } from "../data/guardar-texto-biblioteca";
import { listarSinSecciones } from "../data/listar-sin-secciones";

/**
 * Las secciones en que se lee un documento: el Anexo 1 de cada modalidad, por
 * línea de inversión. Los demás van enteros. Si una versión nueva del anexo
 * cambia el formato y no se puede partir, el documento queda sin secciones
 * (los agentes avisan que no tienen la sección de la línea) y se registra el
 * error para que alguien lo mire.
 */
export function seccionesDe(slug: string, texto: string | null): SeccionParaGuardar[] {
  if (!texto || !esAnexo1(slug)) return [];
  try {
    return partirPorLineasDeInversion(texto).map((s) => ({ ...s, tokens: estimarTokens(s.texto) }));
  } catch (err) {
    console.error(`biblioteca: no se pudo partir ${slug} por línea de inversión:`, err);
    return [];
  }
}

/**
 * Parte los documentos que se leen por secciones y quedaron enteros: los que
 * se guardaron antes de partirlos al extraer, o cuyo formato no se pudo
 * partir y alguien ya corrigió. Devuelve los ids que quedaron partidos.
 */
export async function completarSecciones(): Promise<string[]> {
  const partidos: string[] = [];
  for (const doc of await listarSinSecciones(ANEXOS_1)) {
    const secciones = seccionesDe(doc.slug, doc.texto);
    if (secciones.length === 0) continue;
    await guardarSeccionesBiblioteca(doc.id, secciones);
    partidos.push(doc.slug);
  }
  return partidos;
}
