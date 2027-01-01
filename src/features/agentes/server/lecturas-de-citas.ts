import "server-only";
import { expedienteConMetadatos } from "@/db/expediente";
import { textosDeVersiones } from "@/features/expediente/data/textos-de-versiones";
import { documentoPorNombre, type DocumentoConMetadatos } from "@/features/expediente/server/leer-documento-expediente";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import type { Lectura } from "../domain/soportes";

export type LecturasDeCitas<C> = {
  /** El expediente vigente, como lo pide `verificarCita`. */
  documentos: DocumentoConMetadatos[];
  /** Una por documento citado que puede respaldar algo, con su texto entero. */
  lecturas: Lectura[];
  /** Las citas en su orden, con el nombre exacto del documento, como lo pide `cotejarSoportes`. */
  citas: C[];
  /** Los documentos citados que no respaldan nada, y por qué. Sin lectura, el cotejo también los rechaza. */
  errores: { documento: string; error: string }[];
};

/**
 * Lo que `cotejarSoportes` y `verificarCita` necesitan cuando no hay un turno
 * de Hugo: el conector de Claude no recuerda qué leyó en otra llamada, así que
 * se relee de Postgres cada documento citado, en su versión vigente.
 *
 * Un documento que escribió Hugo o Claude, una copia de la biblioteca o uno
 * sin texto vigente no respalda nada. El último no se extrae aquí: leerlo con
 * leerDocumentoExpediente lo extrae y lo deja guardado.
 */
export async function lecturasDeCitas<C extends { documento: string }>(proyectoId: string, pedidas: readonly C[]): Promise<LecturasDeCitas<C>> {
  const documentos = await expedienteConMetadatos(proyectoId, { conInicio: false });
  const errores = new Map<string, string>();
  const sirven = new Map<string, DocumentoConMetadatos>();
  const citas = pedidas.map((cita) => {
    const encontrado = documentoPorNombre(documentos, cita.documento);
    if ("candidatos" in encontrado) {
      errores.set(
        cita.documento,
        encontrado.candidatos.length > 0
          ? `"${cita.documento}" coincide con varios documentos: ${encontrado.candidatos.join(", ")}. Cita uno por su nombre completo.`
          : `"${cita.documento}" no está en el expediente vigente. Usa el nombre que sale en verExpediente.`,
      );
      return cita;
    }
    const { doc } = encontrado;
    const error = motivoParaNoCitar(doc);
    if (error) errores.set(doc.nombre, error);
    else sirven.set(doc.versionId, doc);
    return { ...cita, documento: doc.nombre };
  });

  const textos = new Map((await textosDeVersiones([...sirven.keys()])).map((t) => [t.versionId, t.texto]));
  const lecturas: Lectura[] = [];
  for (const doc of sirven.values()) {
    const texto = textos.get(doc.versionId);
    if (texto) lecturas.push({ documento: doc.nombre, texto, paginas: null });
    else errores.set(doc.nombre, sinTexto(doc.nombre));
  }
  return { documentos, lecturas, citas, errores: [...errores].map(([documento, error]) => ({ documento, error })) };
}

const sinTexto = (nombre: string) => `"${nombre}" no tiene texto vigente para comprobar la cita. Ábrelo con leerDocumentoExpediente y, si se deja leer, repite la entrega.`;

function motivoParaNoCitar(doc: DocumentoConMetadatos): string | null {
  if (doc.referencia) return `"${doc.nombre}" es una copia de la biblioteca de referencia, no un soporte del proyecto.`;
  if (doc.deHugo) return `"${doc.nombre}" lo escribió Hugo o Claude con datos de otros documentos: no respalda nada. Cita el documento original.`;
  if (!doc.texto?.caracteres || doc.texto.version !== VERSION_EXTRACCION) return sinTexto(doc.nombre);
  return null;
}
