import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { leerTramo } from "@/features/referencia/server/consulta-referencia";
import { documentoDeReferencia } from "@/features/referencia/server/referencia";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { VERSION_INDICE, type TextoConsultable } from "@/lib/ai/recuperacion";
import { descargarDocumento } from "@/lib/storage";
import { normalizarNombre } from "../domain/organizar-expediente";
import type { VersionIndexada } from "./buscar-fragmentos";
import { entradasExpediente, type DocumentoConTexto } from "./textos-expediente";

/** Hasta cuántos candidatos se devuelven cuando un nombre parcial coincide con varios documentos. */
const MAX_CANDIDATOS = 12;

const sinExtension = (nombre: string) => nombre.replace(/\.[a-z0-9]{1,5}$/i, "");

/** Lo que devuelve una lectura del expediente: el tramo leído y el nombre del documento. */
export type LecturaExpediente = { documento: string } & ReturnType<typeof leerTramo>;

/**
 * Cómo se busca un documento por el nombre que escribió Hugo: exacto, sin
 * mayúsculas ni tildes, sin extensión o por una parte del nombre. Una parte
 * que coincide con varios (una encuesta por municipio) no abre ninguno:
 * devuelve los candidatos para que Hugo elija.
 */
export function documentoPorNombre<D extends { nombre: string }>(
  documentos: readonly D[], nombre: string,
): { doc: D } | { candidatos: string[] } {
  const exacto = documentos.find((d) => d.nombre === nombre.trim());
  if (exacto) return { doc: exacto };
  const buscado = normalizarNombre(nombre);
  for (const igual of [(d: D) => normalizarNombre(d.nombre) === buscado, (d: D) => normalizarNombre(sinExtension(d.nombre)) === buscado]) {
    const iguales = documentos.filter(igual);
    if (iguales.length === 1) return { doc: iguales[0] };
  }
  const parciales = buscado ? documentos.filter((d) => normalizarNombre(d.nombre).includes(buscado)) : [];
  if (parciales.length === 1) return { doc: parciales[0] };
  return { candidatos: parciales.slice(0, MAX_CANDIDATOS).map((d) => d.nombre) };
}

/**
 * Los textos que Hugo puede buscar: los ya extraídos con la versión vigente
 * del extractor, para que las posiciones coincidan con leerDocumentoExpediente.
 * Las copias de la biblioteca quedan fuera, tienen sus propias herramientas.
 * `sinTexto` nombra los soportes que la búsqueda no ve (texto pendiente, de
 * una versión anterior del extractor o ilegible): justo después de subir
 * cientos de archivos son muchos, y Hugo no debe concluir que algo falta.
 * `indexadas` trae las versiones para buscar en Postgres solo si todos los
 * textos están indexados con la `VERSION_INDICE` vigente: si falta uno (el
 * relleno no terminó o indexar falló), la búsqueda sigue en memoria y no lo pierde.
 */
export function expedienteBuscable(documentos: readonly DocumentoConTexto[]): {
  textos: TextoConsultable[];
  sinTexto: string[];
  indexadas?: VersionIndexada[];
} {
  const textos: TextoConsultable[] = [];
  const sinTexto: string[] = [];
  const indexadas: VersionIndexada[] = [];
  for (const d of documentos) {
    if (documentoDeReferencia(d.sha256)) continue;
    if (d.texto?.texto && d.texto.version === VERSION_EXTRACCION) {
      textos.push({ documento: d.id, titulo: d.nombre, version: null, texto: d.texto.texto });
      if (d.texto.indice === VERSION_INDICE && d.texto.huella) {
        indexadas.push({ versionId: d.versionId, documento: d.id, titulo: d.nombre, huella: d.texto.huella });
      }
    } else {
      sinTexto.push(d.nombre);
    }
  }
  return { textos, sinTexto, ...(indexadas.length === textos.length && textos.length > 0 && { indexadas }) };
}

/**
 * Lee un documento del expediente por su nombre, en tramos, con el texto que
 * se extrajo al subirlo (o lo extrae ahora si falta). Así Hugo no carga todo el
 * expediente en cada turno: lee lo que la pregunta necesita.
 */
export function herramientaLeerDocumento(
  documentos: readonly DocumentoConTexto[],
  registrar?: (lectura: LecturaExpediente) => void,
) {
  return tool({
    description:
      "Lee un documento del expediente del proyecto por su nombre exacto (del inventario o de buscarEnExpediente), en tramos de unos 30.000 caracteres. " +
      "Para ir a una sección, pasa `desdeTexto` (un título o una frase), o el `desde` de un resultado de buscarEnExpediente. Si la respuesta trae `siguiente`, falta texto: sigue leyendo antes de afirmar que algo no está. " +
      "Cita el documento por su nombre y la página (las marcas de página vienen en el texto).",
    inputSchema: z.object({
      documento: z.string().describe("Nombre del documento tal como sale en el inventario o en buscarEnExpediente."),
      desde: z.number().int().min(0).optional().describe("Carácter desde el que sigue (el `siguiente` de la lectura anterior)."),
      desdeTexto: z.string().optional().describe("Título o frase donde empezar a leer."),
    }),
    execute: async ({ documento, desde, desdeTexto }) => {
      const encontrado = documentoPorNombre(documentos, documento);
      if ("candidatos" in encontrado) {
        return encontrado.candidatos.length
          ? { error: "Ese nombre coincide con varios documentos. Elige uno y pásalo completo.", candidatos: encontrado.candidatos }
          : { error: "Ese documento no está en el expediente. Usa un nombre del inventario o búscalo con buscarEnExpediente." };
      }
      const { doc } = encontrado;
      const [entrada] = await entradasExpediente([doc], descargarDocumento);
      const texto = entrada?.extraido.texto;
      if (!texto) return { documento: doc.nombre, error: "El documento no tiene texto legible (puede ser una imagen escaneada sin OCR)." };
      const lectura = { documento: doc.nombre, ...leerTramo(texto, { desde, desdeTexto }) };
      registrar?.(lectura);
      return lectura;
    },
  });
}
