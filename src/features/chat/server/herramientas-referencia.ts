import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { Modalidad } from "@/db/schema";
import { buscarEnTextos, leerTramo, piezasConsultables, resolverPieza } from "@/features/referencia/server/consulta-referencia";
import { INDICE, leerTextoReferencia } from "@/features/referencia/server/referencia";

/**
 * Herramientas para que el chat lea la biblioteca de referencia bajo demanda,
 * en vez de cargar la normativa en cada turno. El índice va en el prompt
 * (`indiceParaPrompt`) y el modelo pide lo que necesita. Con `modalidad` null
 * (chat de cartera) se consultan los documentos de todas las modalidades.
 */
export function herramientasReferencia({ modalidad }: { modalidad: Modalidad | null }) {
  const opciones = { uso: "chat" as const, modalidad };

  return {
    leerReferencia: tool({
      description:
        "Lee un documento de la biblioteca de referencia de Aliados Oxi (normativa, listas, plantillas y ejemplos) por su id del índice, en tramos de unos 30.000 caracteres. " +
        "Para el Anexo 1 pasa la sección (por ejemplo 'anexo-1-requisitos-viabilidad/04-educacion-publica'). " +
        "Para ir a un numeral o título de un documento largo, pasa `desdeTexto` (por ejemplo '4.2' o 'Requisitos específicos') y la lectura empieza ahí. " +
        "Si la respuesta trae `siguiente`, falta texto: sigue leyendo antes de afirmar que algo no está.",
      inputSchema: z.object({
        documento: z.string().describe("Id del documento o de la sección, tal como sale en el índice."),
        desde: z.number().int().min(0).optional().describe("Carácter desde el que sigue (el `siguiente` de la lectura anterior o el `desde` de una búsqueda)."),
        desdeTexto: z.string().optional().describe("Numeral o título donde empezar a leer. Úsalo en vez de paginar desde el inicio."),
      }),
      execute: async ({ documento, desde, desdeTexto }) => {
        const pieza = resolverPieza(INDICE, { ...opciones, id: documento });
        if (!pieza) {
          return {
            encontrado: false,
            aviso: "Ese id no está en el índice de la biblioteca para la modalidad del proyecto. Usa un id exacto del índice.",
          };
        }
        const lectura = leerTramo(await leerTextoReferencia(pieza.ruta), { desde, desdeTexto });
        return { encontrado: true, documento: pieza.id, titulo: pieza.titulo, version: pieza.version, ...lectura };
      },
    }),

    buscarEnReferencia: tool({
      description:
        "Busca palabras en toda la biblioteca de referencia de Aliados Oxi y devuelve los fragmentos donde aparecen, con documento y página. " +
        "Úsala cuando no sepas en qué documento o numeral está algo (por ejemplo 'certificado uso del suelo' o 'póliza de cumplimiento'). " +
        "Busca palabras literales sin tildes: usa los términos que usaría la norma. Para leer el contexto completo, llama a leerReferencia con el `documento` y el `desde` del fragmento.",
      inputSchema: z.object({
        consulta: z.string().describe("Palabras a buscar, como aparecerían en la norma."),
        documento: z.string().optional().describe("Id de un documento o sección del índice para buscar solo ahí."),
      }),
      execute: async ({ consulta, documento }) => {
        const piezas = documento
          ? [resolverPieza(INDICE, { ...opciones, id: documento })].filter((p) => p !== null)
          : piezasConsultables(INDICE, opciones.uso, modalidad);
        // Un id de documento partido (el Anexo 1 sin sección) busca en todas sus secciones.
        const objetivo =
          documento && piezas.length === 0
            ? piezasConsultables(INDICE, opciones.uso, modalidad).filter((p) => p.id.startsWith(`${documento.trim()}/`))
            : piezas;
        if (objetivo.length === 0) {
          return { encontrados: 0, resultados: [], aviso: "Ese id no está en el índice de la biblioteca para la modalidad del proyecto." };
        }
        const textos = await Promise.all(objetivo.map(async (pieza) => ({ pieza, texto: await leerTextoReferencia(pieza.ruta) })));
        const resultados = buscarEnTextos(textos, consulta);
        return {
          encontrados: resultados.length,
          resultados,
          ...(resultados.length === 0
            ? { aviso: "Sin coincidencias. Prueba con otras palabras o lee el documento que debería traerlo antes de concluir que la norma no lo exige." }
            : {}),
        };
      },
    }),
  };
}
