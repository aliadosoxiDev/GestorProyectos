import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { huellaTexto, recuperar, type TextoConsultable } from "@/lib/ai/recuperacion";
import { leerTramo } from "@/features/referencia/server/consulta-referencia";

/**
 * Búsqueda BM25 en el texto extraído del expediente. La usan el chat de
 * proyecto y los agentes de fase: con cientos de archivos es la forma de
 * encontrar un dato sin abrirlos uno por uno.
 */
export function herramientaBuscarEnExpediente(textos: TextoConsultable[]) {
  return tool({
    description: "Busca por palabras y conceptos en el texto extraído del proyecto, incluso en secciones fuera del mensaje inicial. Cita título y página. Un resultado parecido requiere comprobar el contexto. Si sinCobertura trae palabras, ningún resultado las contiene. Dilo y no presentes los resultados como respuesta completa.",
    inputSchema: z.object({
      consulta: z.string().trim().min(2).max(300),
      documento: z.string().optional().describe("Id exacto de una búsqueda anterior o nombre de archivo"),
    }),
    execute: async ({ consulta, documento }) => {
      const disponibles = textos.filter((t) => !documento || t.documento === documento || t.titulo === documento);
      if (!disponibles.length) return { resultados: [], aviso: "No hay texto extraído para esa selección en este expediente" };
      return recuperar(disponibles, consulta);
    },
  });
}

/** Solo tiene acceso a la instantánea que se preparó para este turno del proyecto. */
export function herramientasExpediente(textos: TextoConsultable[]) {
  return {
    buscarEnExpediente: herramientaBuscarEnExpediente(textos),
    leerExpediente: tool({
      description: "Amplía una coincidencia de buscarEnExpediente. Usa el id de documento, la huella y desde del resultado. Si hay siguiente puedes continuar desde ahí.",
      inputSchema: z.object({
        documento: z.string(), huella: z.string(), desde: z.number().int().nonnegative(),
      }),
      execute: async ({ documento, huella, desde }) => {
        const doc = textos.find((t) => t.documento === documento);
        if (!doc || huellaTexto(doc.texto) !== huella) return { aviso: "Documento ausente o modificado. Repite la búsqueda en el expediente" };
        return { documento, titulo: doc.titulo, huella, ...leerTramo(doc.texto, { desde, max: 12000 }) };
      },
    }),
  };
}
