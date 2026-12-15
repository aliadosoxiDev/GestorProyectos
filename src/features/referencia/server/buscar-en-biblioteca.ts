import "server-only";
import { recuperar } from "@/lib/ai/recuperacion";
import type { PiezaReferencia } from "./referencia";

/**
 * Lo que hace `buscarEnReferencia` con los textos ya leídos: BM25 sobre términos
 * y grupos de conceptos, con la frase literal completa primero. Antes se probaba
 * una búsqueda literal y BM25 solo si esa no encontraba nada, pero la literal
 * respondía casi todas las preguntas y acertaba menos (50 % frente a 73 % entre
 * los ocho primeros en `pnpm eval:recuperacion`). Separada de la herramienta para
 * que la evaluación mida este mismo camino.
 */
export async function buscarEnBiblioteca(
  textos: Array<{ pieza: Pick<PiezaReferencia, "id" | "titulo" | "version">; texto: string }>,
  consulta: string,
  { vectorizar }: {
    /** Null para no reordenar con embeddings, como en la evaluación sin red. */
    vectorizar?: Parameters<typeof recuperar>[3];
  } = {},
) {
  const { motor, resultados, sinCobertura } = await recuperar(textos.map(({ pieza, texto }) => ({
    documento: pieza.id, titulo: pieza.titulo, version: pieza.version, texto,
  })), consulta, undefined, vectorizar);
  return {
    motor, encontrados: resultados.length,
    resultados, sinCobertura,
    ...(resultados.length === 0
      ? { aviso: "Sin coincidencias. Prueba con otras palabras o lee el documento que debería traerlo antes de concluir que la norma no lo exige." }
      : {}),
  };
}
