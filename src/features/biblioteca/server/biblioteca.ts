import "server-only";
import { FASES_PROYECTO } from "@/features/proyectos/fases";
import { MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import { INDICE, leerTextoReferencia, type DocumentoReferencia } from "@/features/referencia/server/referencia";
import { bloquesDeTexto, type Bloque } from "@/features/requisitos/fuente";
import { DOCUMENTOS_REQUISITO } from "@/features/requisitos/documentos";
import { CATEGORIAS, ENTREGABLES_DE, LECTORES, ORDEN_CATEGORIAS, categoriaDe, formatoDe, type CategoriaBiblioteca } from "../categorias";
import type { FiltroBiblioteca } from "../schemas";

/** Un archivo de la biblioteca, listo para la interfaz. */
export type ArchivoBiblioteca = {
  id: string;
  titulo: string;
  descripcion: string;
  version: string | null;
  formato: string;
  extension: string;
  /** Modalidades, opciones y fases a las que se limita. Vacío si sirve para todas. */
  aplicaA: string[];
  /** Entregables del expediente en que se usa. */
  entregables: string[];
  /** Agentes que lo leen. */
  lectores: string[];
};

export type GrupoBiblioteca = {
  categoria: CategoriaBiblioteca;
  nombre: string;
  descripcion: string;
  archivos: ArchivoBiblioteca[];
};

export type Biblioteca = {
  grupos: GrupoBiblioteca[];
  total: number;
  /** El archivo abierto en el visor y su texto en bloques. */
  abierto: ArchivoBiblioteca | null;
  bloques: Bloque[];
};

function aplica(doc: DocumentoReferencia, { modalidad, opcion, fase }: FiltroBiblioteca) {
  return (
    (!modalidad || !doc.modalidades || doc.modalidades.includes(modalidad)) &&
    (!opcion || !doc.opciones || doc.opciones.includes(opcion)) &&
    (!fase || !doc.fases || doc.fases.includes(fase))
  );
}

function aArchivo(doc: DocumentoReferencia): ArchivoBiblioteca {
  return {
    id: doc.id,
    titulo: doc.titulo,
    descripcion: doc.descripcion,
    version: doc.version,
    ...formatoDe(doc.archivo),
    aplicaA: [
      ...(doc.modalidades ?? []).map((m) => MODALIDADES_PROYECTO[m].nombre),
      ...(doc.opciones ?? []).map((o) => OPCIONES_VINCULACION[o].nombre),
      ...(doc.fases ?? []).map((f) => FASES_PROYECTO[f].nombre),
    ],
    entregables: (ENTREGABLES_DE[doc.id] ?? []).map((e) => DOCUMENTOS_REQUISITO[e].nombre),
    lectores: doc.usos.map((u) => LECTORES[u]),
  };
}

/** El texto extraído entero: los documentos partidos (el Anexo 1) se leen sección por sección. */
async function textoCompleto(doc: DocumentoReferencia) {
  if (doc.ruta) return leerTextoReferencia(doc.ruta);
  if (!doc.secciones) return "";
  const partes = await Promise.all(doc.secciones.map((s) => leerTextoReferencia(s.ruta)));
  return partes.join("\n\n");
}

/**
 * Los archivos de la ART que aplican al filtro, agrupados por su uso, y el
 * texto del pedido (el primero de la lista si no se pidió ninguno o el filtro
 * lo deja fuera).
 */
export async function prepararBiblioteca(filtro: FiltroBiblioteca, pedido: string | undefined): Promise<Biblioteca> {
  const visibles = INDICE.documentos.filter((d) => aplica(d, filtro));
  const grupos = ORDEN_CATEGORIAS.map((categoria) => ({
    categoria,
    ...CATEGORIAS[categoria],
    docs: visibles.filter((d) => categoriaDe(d) === categoria),
  })).filter((g) => g.docs.length > 0);

  const ordenados = grupos.flatMap((g) => g.docs);
  const abierto = ordenados.find((d) => d.id === pedido) ?? ordenados[0] ?? null;

  return {
    grupos: grupos.map(({ docs, ...g }) => ({ ...g, archivos: docs.map(aArchivo) })),
    total: visibles.length,
    abierto: abierto && aArchivo(abierto),
    bloques: abierto ? bloquesDeTexto(await textoCompleto(abierto)) : [],
  };
}
