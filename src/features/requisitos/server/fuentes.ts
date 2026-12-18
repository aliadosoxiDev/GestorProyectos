import "server-only";
import type { Catalogo } from "@/features/catalogos/catalogo";
import { leerTextos, obtenerIndice } from "@/features/referencia/server/indice";
import { fuentesDeCatalogo, type DocumentoReferencia } from "@/features/referencia/server/referencia";
import { bloquesDeTexto, type Bloque } from "@/lib/bloques-de-texto";
import { numeralDeRequisito } from "../domain/fuente";

/** Un documento que el visor ofrece, sin su texto. */
export type FuenteVisor = {
  id: string;
  /** Nombre corto para la pestaña. */
  etiqueta: string;
  titulo: string;
  version: string | null;
  /** Extensión del original (`.xlsx`, `.pdf`), para el botón de descarga. */
  extension: string;
};

export type FuentesCatalogo = {
  fuentes: FuenteVisor[];
  /** La lista de verificación de la ART, si la biblioteca la tiene. */
  listaId: string | null;
  /** El documento abierto y su texto en bloques. */
  actual: string | null;
  bloques: Bloque[];
  /** Numeral de la lista de cada código, o null si no figura en ella. */
  numerales: Record<string, string | null>;
};

const ETIQUETAS: Record<string, string> = {
  "manual-operativo-oxi": "Manual Operativo",
  "manual-operativo-oxi-r": "Manual OXI-R",
  "decreto-1389-2026": "Decreto 1389",
};

function aFuente(doc: DocumentoReferencia, lista: boolean): FuenteVisor {
  return {
    id: doc.id,
    // En las listas, lo que va antes del primer punto: "Anexo 5 del Manual OXI-R".
    etiqueta: lista ? doc.titulo.split(". ")[0] : (ETIQUETAS[doc.id] ?? doc.titulo),
    titulo: doc.titulo,
    version: doc.version,
    extension: doc.archivo.slice(doc.archivo.lastIndexOf(".")).toLowerCase(),
  };
}

/**
 * Los documentos de donde sale una lista de requisitos, el texto del que se
 * pidió (la lista si no se pidió ninguno o no es de esta lista) y el enlace de
 * cada código con su numeral.
 */
export async function prepararFuentes(catalogo: Catalogo, pedida: string | undefined, codigos: string[]): Promise<FuentesCatalogo> {
  const { lista, normativa } = fuentesDeCatalogo(await obtenerIndice(), catalogo);
  const docs = [...(lista ? [lista] : []), ...normativa];
  const actual = docs.find((d) => d.id === pedida) ?? docs[0] ?? null;

  const rutaActual = actual?.ruta && actual !== lista ? actual.ruta : null;
  const textos = await leerTextos([lista?.ruta, rutaActual].filter((r): r is string => Boolean(r)));
  const textoLista = (lista?.ruta && textos.get(lista.ruta)) || "";
  const textoActual = rutaActual ? (textos.get(rutaActual) ?? "") : null;
  const bloquesLista = bloquesDeTexto(textoLista);

  return {
    fuentes: docs.map((d) => aFuente(d, d === lista)),
    listaId: lista?.id ?? null,
    actual: actual?.id ?? null,
    bloques: textoActual === null ? bloquesLista : bloquesDeTexto(textoActual),
    numerales: Object.fromEntries(codigos.map((c) => [c, lista ? numeralDeRequisito(c, bloquesLista) : null])),
  };
}
