import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { leerTramo } from "@/features/referencia/server/consulta-referencia";
import { entradasExpediente, type DocumentoConTexto } from "@/features/proyectos/server/textos-expediente";
import type { Lectura } from "../domain/soportes";
import { descargarDocumento } from "@/lib/storage";

/** Cómo se busca un documento por el nombre que escribió Hugo: exacto, sin mayúsculas o contenido. */
export function documentoPorNombre<D extends { nombre: string }>(documentos: readonly D[], nombre: string): D | undefined {
  const buscado = nombre.trim().toLowerCase();
  return (
    documentos.find((d) => d.nombre === nombre.trim()) ??
    documentos.find((d) => d.nombre.toLowerCase() === buscado) ??
    documentos.find((d) => d.nombre.toLowerCase().includes(buscado))
  );
}

/** La lista del expediente para el contexto: nombre, páginas y si se puede leer. */
export function textoListaExpediente(documentos: readonly DocumentoConTexto[]): string {
  if (documentos.length === 0) return "=== EXPEDIENTE ===\nTodavía no hay documentos en el expediente.";
  const lineas = documentos.map((d) => {
    const paginas = d.texto?.paginas ? `, ${d.texto.paginas} págs.` : "";
    const legible = d.texto && d.texto.estado !== "texto" ? ", sin texto legible" : "";
    return `- ${d.nombre}${paginas}${legible}`;
  });
  return `=== EXPEDIENTE (${documentos.length} documentos) ===\nSolo ves los nombres: lee el texto con leerDocumentoExpediente.\n${lineas.join("\n")}`;
}

/**
 * Lee un documento del expediente por su nombre, en tramos, con el texto que
 * se extrajo al subirlo (o lo extrae ahora si falta). Así Hugo no carga todo el
 * expediente en cada turno: lee lo que la pregunta necesita.
 */
export function herramientaLeerDocumento(
  documentos: readonly DocumentoConTexto[],
  registrar?: (lectura: Lectura) => void,
) {
  return tool({
    description:
      "Lee un documento del expediente del proyecto por su nombre exacto (de la lista del expediente), en tramos de unos 30.000 caracteres. " +
      "Para ir a una sección, pasa `desdeTexto` (un título o una frase). Si la respuesta trae `siguiente`, falta texto: sigue leyendo antes de afirmar que algo no está. " +
      "Cita el documento por su nombre y la página (las marcas de página vienen en el texto).",
    inputSchema: z.object({
      documento: z.string().describe("Nombre del documento tal como sale en la lista del expediente."),
      desde: z.number().int().min(0).optional().describe("Carácter desde el que sigue (el `siguiente` de la lectura anterior)."),
      desdeTexto: z.string().optional().describe("Título o frase donde empezar a leer."),
    }),
    execute: async ({ documento, desde, desdeTexto }) => {
      const doc = documentoPorNombre(documentos, documento);
      if (!doc) return { error: "Ese documento no está en el expediente. Usa un nombre de la lista." };
      const [entrada] = await entradasExpediente([doc], descargarDocumento);
      const texto = entrada?.extraido.texto;
      if (!texto) return { documento: doc.nombre, error: "El documento no tiene texto legible (puede ser una imagen escaneada sin OCR)." };
      const lectura = { documento: doc.nombre, ...leerTramo(texto, { desde, desdeTexto }) };
      registrar?.(lectura);
      return lectura;
    },
  });
}
