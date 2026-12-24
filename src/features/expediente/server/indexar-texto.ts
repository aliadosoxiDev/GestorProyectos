import "server-only";
import { fragmentosParaIndice, huellaTexto, VERSION_INDICE } from "@/lib/ai/recuperacion";
import { guardarFragmentos } from "@/features/expediente/data/guardar-fragmentos";
import { textoParaIndexar } from "@/features/expediente/data/texto-para-indexar";

/**
 * Fragmenta el texto de una versión y guarda los fragmentos para buscar en
 * Postgres. Devuelve cuántos guardó, o null si el texto guardado ya no es
 * este (se volvió a extraer mientras tanto).
 */
export async function indexarTexto(versionId: string, texto: string): Promise<number | null> {
  const fragmentos = fragmentosParaIndice(texto);
  const guardado = await guardarFragmentos(versionId, huellaTexto(texto), VERSION_INDICE, fragmentos);
  return guardado ? fragmentos.length : null;
}

/** Indexa el texto ya guardado de una versión. Null si no tiene texto o cambió mientras se indexaba. */
export async function indexarVersion(versionId: string): Promise<number | null> {
  const guardado = await textoParaIndexar(versionId);
  if (!guardado) return null;
  const fragmentos = fragmentosParaIndice(guardado.texto);
  return (await guardarFragmentos(versionId, guardado.huella, VERSION_INDICE, fragmentos)) ? fragmentos.length : null;
}
