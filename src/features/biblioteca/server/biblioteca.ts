import "server-only";
import { FASES_PROYECTO } from "@/features/proyectos/fases";
import { MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import { documentoPorId, INDICE, leerTextoReferencia, type DocumentoReferencia } from "@/features/referencia/server/referencia";
import { bloquesDeTexto, type Bloque } from "@/features/requisitos/fuente";
import { DOCUMENTOS_REQUISITO } from "@/features/requisitos/documentos";
import {
  CATEGORIAS,
  ENTREGABLES_DE,
  LECTORES,
  ORDEN_CATEGORIAS,
  ORIGENES,
  categoriaDe,
  formatoDe,
  type CategoriaBiblioteca,
  type OrigenBiblioteca,
} from "../categorias";
import type { FiltroBiblioteca } from "../schemas";

/** Sección navegable de un documento extenso (por ejemplo, una línea del Anexo 1). */
export type SeccionBiblioteca = {
  id: string;
  titulo: string;
  paginas: [number, number];
};

/** Un archivo de la biblioteca, listo para la interfaz. */
export type ArchivoBiblioteca = {
  id: string;
  titulo: string;
  descripcion: string;
  archivo: string;
  version: string | null;
  formato: string;
  extension: string;
  categoria: CategoriaBiblioteca;
  categoriaNombre: string;
  origen: OrigenBiblioteca;
  origenNombre: string;
  /** Modalidades, opciones y fases específicas. Vacío si aplica a todas. */
  modalidades: string[];
  opciones: string[];
  fases: string[];
  /** Resumen combinado de aplicabilidad. */
  aplicaA: string[];
  /** Entregables del expediente en que se usa. */
  entregables: string[];
  /** Agentes que lo leen. */
  lectores: string[];
  /** Secciones navegables cuando el documento está partido por líneas o capítulos. */
  secciones: SeccionBiblioteca[];
};

export type GrupoBiblioteca = {
  categoria: CategoriaBiblioteca;
  origen: OrigenBiblioteca;
  nombre: string;
  descripcion: string;
  archivos: ArchivoBiblioteca[];
};

export type Biblioteca = {
  grupos: GrupoBiblioteca[];
  total: number;
};

export type DetalleDocumentoBiblioteca = {
  archivo: ArchivoBiblioteca;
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
  const categoria = categoriaDe(doc);
  const modalidades = (doc.modalidades ?? []).map((m) => MODALIDADES_PROYECTO[m].nombre);
  const opciones = (doc.opciones ?? []).map((o) => OPCIONES_VINCULACION[o].nombre);
  const fases = (doc.fases ?? []).map((f) => FASES_PROYECTO[f].nombre);
  return {
    id: doc.id,
    titulo: doc.titulo,
    descripcion: doc.descripcion,
    archivo: doc.archivo,
    version: doc.version,
    ...formatoDe(doc.archivo),
    categoria,
    categoriaNombre: CATEGORIAS[categoria].nombre,
    origen: CATEGORIAS[categoria].origen,
    origenNombre: ORIGENES[CATEGORIAS[categoria].origen].nombre,
    modalidades,
    opciones,
    fases,
    aplicaA: [...modalidades, ...opciones, ...fases],
    entregables: (ENTREGABLES_DE[doc.id] ?? []).map((e) => DOCUMENTOS_REQUISITO[e].nombre),
    lectores: doc.usos.map((u) => LECTORES[u]),
    secciones: (doc.secciones ?? []).map((s) => ({ id: s.id, titulo: s.titulo, paginas: s.paginas })),
  };
}

/** El texto extraído entero: los documentos partidos (el Anexo 1) se leen sección por sección. */
async function textoCompleto(doc: DocumentoReferencia) {
  if (doc.ruta) return leerTextoReferencia(doc.ruta);
  if (!doc.secciones) return "";
  const partes = await Promise.all(doc.secciones.map((s) => leerTextoReferencia(s.ruta)));
  return partes.join("\n\n");
}

/** Los archivos que aplican al filtro, agrupados por su uso (las categorías ya vienen ordenadas por origen). */
export function prepararBiblioteca(filtro: FiltroBiblioteca): Biblioteca {
  const visibles = INDICE.documentos.filter((d) => aplica(d, filtro));
  const grupos = ORDEN_CATEGORIAS.map((categoria) => ({
    categoria,
    ...CATEGORIAS[categoria],
    docs: visibles.filter((d) => categoriaDe(d) === categoria),
  })).filter((g) => g.docs.length > 0);

  return {
    grupos: grupos.map(({ docs, ...g }) => ({ ...g, archivos: docs.map(aArchivo) })),
    total: visibles.length,
  };
}

/** Detalle completo y texto extraído de un documento de la biblioteca. */
export async function obtenerDocumentoBiblioteca(id: string): Promise<DetalleDocumentoBiblioteca | null> {
  const doc = documentoPorId(id);
  if (!doc) return null;
  return {
    archivo: aArchivo(doc),
    bloques: bloquesDeTexto(await textoCompleto(doc)),
  };
}
