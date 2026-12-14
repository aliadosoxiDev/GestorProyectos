import "server-only";
import { recuperar, huellaTexto } from "@/lib/ai/recuperacion";
import { tool } from "ai";
import { z } from "zod";
import type { Modalidad } from "@/db/schema";
import { buscarEnTextos, leerTramo, piezasConsultables, resolverPieza } from "./consulta-referencia";
import { leerTexto, leerTextos, obtenerIndice } from "./indice";
import type { DocumentoReferencia } from "./referencia";

/** Tipos de documento por los que se puede filtrar una búsqueda, en el orden del índice. */
const TIPOS_REFERENCIA = ["normativa", "lista", "plantilla", "ejemplo", "concepto"] as const satisfies readonly DocumentoReferencia["tipo"][];

/**
 * Herramientas para que el chat lea la biblioteca de referencia bajo demanda,
 * en vez de cargar la normativa en cada turno. El índice va en el prompt
 * (`indiceParaPrompt`) y el modelo pide lo que necesita. Con `modalidad` null
 * (chat de cartera) se consultan los documentos de todas las modalidades.
 *
 * El índice se lee en cada llamada: un archivo subido a la biblioteca a mitad
 * de la conversación ya se puede leer.
 */
/**
 * Cómo responder cuando la biblioteca no trae el tema. Sale de una prueba con
 * Paula (2026-12-05): preguntó si en OXI-R se puede anticipar el impuesto y no
 * pagar la autorretención. "Autorretención" no aparece en ningún documento, y
 * Hugo explicó los aportes anticipados sin contestar lo que se le preguntó.
 * Va en las instrucciones del chat del proyecto y del de cartera.
 */
export const REGLAS_FUERA_DE_LA_BIBLIOTECA = `Cuando la biblioteca no trae el tema:
- Contesta la pregunta exacta que te hicieron, no una parecida. Empieza con sí, no, depende o no lo sé, y después el detalle.
- Antes de concluir que algo no está, busca también con los términos que usaría la norma (por ejemplo, para "autorretención" prueba "retención", "anticipo" y "aporte anticipado").
- Si después de buscar el tema no aparece, dilo en la primera línea: "La biblioteca de Aliados Oxi no trata la autorretención".
- Luego separa dos partes con su título. "Lo que dice la biblioteca": lo relacionado que sí encontraste, con su cita, y por qué no responde del todo. "Lo que sé por fuera de la biblioteca": tu conocimiento general (por ejemplo, del Estatuto Tributario), aclarando que no está en las fuentes de la firma y que hay que confirmarlo con el asesor (tributario o jurídico, según el tema). Si tampoco lo sabes, dilo en vez de rellenar con temas cercanos.
- Cierra sugiriendo subir a la Biblioteca la fuente que lo resuelva (un concepto del asesor, una norma o una circular), para que la próxima respuesta se base en ella.`;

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
        huella: z.string().optional().describe("Huella devuelta por la búsqueda para comprobar la versión"),
        desde: z.number().int().min(0).optional().describe("Carácter desde el que sigue (el `siguiente` de la lectura anterior o el `desde` de una búsqueda)."),
        desdeTexto: z.string().optional().describe("Numeral o título donde empezar a leer. Úsalo en vez de paginar desde el inicio."),
      }),
      execute: async ({ documento, desde, desdeTexto, huella }) => {
        const pieza = resolverPieza(await obtenerIndice(), { ...opciones, id: documento });
        if (!pieza) {
          return {
            encontrado: false,
            aviso: "Ese id no está en el índice de la biblioteca para la modalidad del proyecto. Usa un id exacto del índice.",
          };
        }
        const texto = await leerTexto(pieza.ruta);
        if (huella && huella !== huellaTexto(texto)) return { encontrado: false, aviso: "La versión cambió. Repite la búsqueda" };
        const lectura = leerTramo(texto, { desde, desdeTexto });
        return { encontrado: true, documento: pieza.id, titulo: pieza.titulo, version: pieza.version, ...lectura };
      },
    }),

    buscarEnReferencia: tool({
      description:
        "Busca palabras en toda la biblioteca de referencia de Aliados Oxi y devuelve los fragmentos donde aparecen, con documento y página. " +
        "Úsala cuando no sepas en qué documento o numeral está algo (por ejemplo 'certificado uso del suelo' o 'póliza de cumplimiento'). " +
        "Busca sin tildes y por conceptos si faltan coincidencias. Usa la huella para comprobar la versión al leer. Para leer el contexto completo, llama a leerReferencia con el `documento` y el `desde` del fragmento. " +
        "Si sinCobertura trae palabras, ningún resultado las contiene. Dilo y no presentes los resultados como respuesta completa. " +
        "Si la pregunta es qué exige la norma, filtra con `tipos` (por ejemplo ['normativa', 'lista', 'concepto']): así los ejemplos de proyectos no ocupan los resultados.",
      inputSchema: z.object({
        consulta: z.string().trim().min(2).max(300).describe("Palabras a buscar, como aparecerían en la norma."),
        porConceptos: z.boolean().optional().describe("Busca por significado aunque haya coincidencias literales"),
        documento: z.string().optional().describe("Id de un documento o sección del índice para buscar solo ahí."),
        tipos: z
          .array(z.enum(TIPOS_REFERENCIA))
          .optional()
          .describe(
            "Busca solo en estos tipos de documento: normativa, lista (de verificación), plantilla, ejemplo (proyectos y diagnósticos diligenciados) o concepto (de asesores y del equipo). Sin este campo busca en todos.",
          ),
      }),
      execute: async ({ consulta, documento, tipos, porConceptos }) => {
        const indice = await obtenerIndice();
        const piezas = documento
          ? [resolverPieza(indice, { ...opciones, id: documento })].filter((p) => p !== null)
          : piezasConsultables(indice, opciones.uso, modalidad).filter((p) => !tipos?.length || tipos.includes(p.tipo));
        // Un id de documento partido (el Anexo 1 sin sección) busca en todas sus secciones.
        const objetivo =
          documento && piezas.length === 0
            ? piezasConsultables(indice, opciones.uso, modalidad).filter((p) => p.id.startsWith(`${documento.trim()}/`))
            : piezas;
        if (objetivo.length === 0) {
          const aviso = documento
            ? "Ese id no está en el índice de la biblioteca para la modalidad del proyecto."
            : "No hay documentos de esos tipos en el índice para la modalidad del proyecto. Busca sin `tipos`.";
          return { encontrados: 0, resultados: [], aviso };
        }
        // Un archivo retirado entre leer el índice y su texto no viene en el mapa: se salta sin tumbar la búsqueda.
        const porRuta = await leerTextos(objetivo.map((p) => p.ruta));
        const textos = objetivo.flatMap((pieza) => {
          const texto = porRuta.get(pieza.ruta);
          return texto === undefined ? [] : [{ pieza, texto }];
        });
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
        })), consulta);
        return {
          motor, encontrados: resultados.length,
          resultados, sinCobertura,
          ...(resultados.length === 0
            ? { aviso: "Sin coincidencias. Prueba con otras palabras o lee el documento que debería traerlo antes de concluir que la norma no lo exige." }
            : {}),
        };
      },
    }),
  };
}
