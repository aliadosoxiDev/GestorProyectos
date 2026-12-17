import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { buscadorDe, huellaTexto, type TextoConsultable } from "@/lib/ai/recuperacion";
import { leerTramo } from "@/features/referencia/server/consulta-referencia";
import { documentoPorNombre, herramientaLeerDocumento } from "./leer-documento-expediente";
import type { DocumentoConTexto } from "./textos-expediente";

/** Cuántos nombres de documentos sin texto se listan en el aviso. */
const MAX_SIN_TEXTO_LISTADOS = 10;

/** El aviso de los documentos que la búsqueda no vio, o nada si los vio todos. */
function avisoSinTexto(sinTexto: readonly string[]) {
  if (!sinTexto.length) return {};
  const listados = sinTexto.slice(0, MAX_SIN_TEXTO_LISTADOS).join(", ");
  const resto = sinTexto.length > MAX_SIN_TEXTO_LISTADOS ? ` y ${sinTexto.length - MAX_SIN_TEXTO_LISTADOS} más` : "";
  return {
    documentosSinTexto:
      `${sinTexto.length} ${sinTexto.length === 1 ? "documento no entró" : "documentos no entraron"} en la búsqueda porque no tienen texto extraído o legible: ${listados}${resto}. ` +
      "Si la pregunta depende de ellos, ábrelos con leerDocumentoExpediente antes de decir que algo no está.",
  };
}

/**
 * Búsqueda BM25 en el texto extraído del expediente. La usan el chat de
 * proyecto y los agentes de fase: con cientos de archivos es la forma de
 * encontrar un dato sin abrirlos uno por uno. El índice se arma en la primera
 * búsqueda del turno y se reutiliza en las siguientes. `sinTexto` son los
 * documentos que la búsqueda no ve (ver `expedienteBuscable`).
 */
export function herramientaBuscarEnExpediente({ textos, sinTexto = [] }: { textos: TextoConsultable[]; sinTexto?: readonly string[] }) {
  const buscadores = new Map<string, ReturnType<typeof buscadorDe>>();
  /** El buscador de una selección: se indexa la primera vez y se reutiliza en el turno. */
  function buscarCon(clave: string, seleccion: TextoConsultable[]) {
    let buscar = buscadores.get(clave);
    if (!buscar) buscadores.set(clave, (buscar = buscadorDe(seleccion)));
    return buscar;
  }
  // Los mismos nombres que acepta leerDocumentoExpediente (sin tildes, sin
  // extensión o una parte), más el id de un resultado anterior.
  const elegibles = [
    ...textos.map((t) => ({ nombre: t.titulo, texto: t as TextoConsultable | null })),
    ...sinTexto.map((nombre) => ({ nombre, texto: null })),
  ];
  function elegirDocumento(documento: string) {
    const porId = textos.find((t) => t.documento === documento);
    return porId ? { doc: { nombre: porId.titulo, texto: porId } } : documentoPorNombre(elegibles, documento);
  }
  return tool({
    description: "Busca por palabras y conceptos en el texto extraído del proyecto, incluso en secciones fuera del mensaje inicial. Cita título y página. Un resultado parecido requiere comprobar el contexto. Si sinCobertura trae palabras, ningún resultado las contiene. Dilo y no presentes los resultados como respuesta completa. Si trae documentosSinTexto, esos archivos no se buscaron.",
    inputSchema: z.object({
      consulta: z.string().trim().min(2).max(300),
      documento: z.string().optional().describe("Para buscar en un solo documento: el id de un resultado anterior o su nombre (del inventario, sin tildes ni extensión también sirve)"),
    }),
    execute: async ({ consulta, documento }) => {
      if (!documento) {
        if (!textos.length) return { resultados: [], aviso: "No hay texto extraído en este expediente", ...avisoSinTexto(sinTexto) };
        return { ...(await buscarCon("", textos)(consulta)), ...avisoSinTexto(sinTexto) };
      }
      const elegido = elegirDocumento(documento);
      if ("candidatos" in elegido) {
        return elegido.candidatos.length
          ? { resultados: [], aviso: "Ese nombre coincide con varios documentos. Elige uno y pásalo completo, o busca sin documento.", candidatos: elegido.candidatos }
          : { resultados: [], aviso: "Ese documento no está en el expediente. Usa un nombre del inventario o busca sin documento." };
      }
      const { texto, nombre } = elegido.doc;
      if (!texto) return { resultados: [], ...avisoSinTexto([nombre]) };
      return buscarCon(texto.documento, [texto])(consulta);
    },
  });
}

/**
 * Las herramientas del expediente en el chat de proyecto. Buscar y ampliar
 * trabajan sobre la instantánea que se preparó para el turno. Leer por nombre
 * sirve para abrir un documento del inventario o uno que no tenía texto.
 */
export function herramientasExpediente({ textos, sinTexto = [], documentos }: {
  textos: TextoConsultable[];
  sinTexto?: readonly string[];
  documentos: readonly DocumentoConTexto[];
}) {
  return {
    buscarEnExpediente: herramientaBuscarEnExpediente({ textos, sinTexto }),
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
    leerDocumentoExpediente: herramientaLeerDocumento(documentos),
  };
}
