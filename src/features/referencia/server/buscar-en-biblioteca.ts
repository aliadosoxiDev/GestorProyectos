import "server-only";
import { huellaTexto, recuperar } from "@/lib/ai/recuperacion";
import { buscarEnTextos } from "./consulta-referencia";
import type { PiezaReferencia } from "./referencia";

/**
 * Lo que hace `buscarReferencia` con los textos ya leídos: primero la búsqueda
 * literal y, si no encuentra nada o se pide por conceptos, la recuperación con
 * BM25. Separada de la herramienta para que la evaluación mida este mismo camino.
 */
export async function buscarEnBiblioteca(
  textos: Array<{ pieza: Pick<PiezaReferencia, "id" | "titulo" | "version">; texto: string }>,
  consulta: string,
  { porConceptos = false, vectorizar }: {
    porConceptos?: boolean;
    /** Null para no reordenar con embeddings, como en la evaluación sin red. */
    vectorizar?: Parameters<typeof recuperar>[3];
  } = {},
) {
  const literales = porConceptos ? [] : buscarEnTextos(textos, consulta);
  if (literales.length) {
    const resultados = literales.map((r) => {
      const t = textos.find((t) => t.pieza.id === r.documento)!;
      return { ...r, version: t.pieza.version, huella: huellaTexto(t.texto) };
    });
    return { motor: "literal", encontrados: resultados.length, resultados };
  }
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
