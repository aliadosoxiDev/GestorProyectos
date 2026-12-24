import "server-only";
import type { EstadoTexto, FaseProyecto, Modalidad, OpcionVinculacion, UsoReferencia } from "@/db/schema";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { buscarDocumento, leerTexto, obtenerIndiceCompleto } from "@/features/referencia/server/indice";
import { versionVista } from "@/features/referencia/server/version-vista";
import type { DocumentoReferencia } from "@/features/referencia/server/referencia";
import { DOCUMENTOS_REQUISITO } from "@/features/requisitos/domain/documentos";
import { bloquesDeTexto, type Bloque } from "@/lib/bloques-de-texto";
import { CONFIG_FUENTES, FUENTES, type Fuente } from "../domain/fuentes";
import {
  CATEGORIAS,
  ENTREGABLES_DE,
  LECTORES,
  ORDEN_CATEGORIAS,
  ORIGENES,
  categoriaDe,
  esCategoriaDeProyecto,
  formatoDe,
  type CategoriaBiblioteca,
  type OrigenBiblioteca,
} from "../domain/categorias";
import { listarCarpetasBiblioteca } from "../data/listar-carpetas-biblioteca";
import { listarSincronizacionesBiblioteca } from "../data/listar-sincronizaciones-biblioteca";
import type { FiltroBiblioteca } from "../schemas";

/** Sección navegable de un documento extenso (por ejemplo, una línea del Anexo 1). */
export type SeccionBiblioteca = {
  id: string;
  titulo: string;
  paginas: [number, number];
};

/** Un archivo de la biblioteca, listo para la interfaz. */
export type ArchivoBiblioteca = {
  versionVista: string;
  id: string;
  titulo: string;
  descripcion: string;
  archivo: string;
  /** Cuándo se agregó o, si se sincroniza, cuándo cambió por última vez (ISO). */
  fecha: string | null;
  version: string | null;
  bpin: string | null;
  /** Subcarpeta de proyecto, solo en las categorías de proyectos. */
  proyecto: string | null;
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
  /**
   * Solo en los subidos desde la app, que se pueden editar y retirar: si ya se
   * extrajo el texto (null: todavía no) y los valores con que se subió.
   */
  subido: {
    estado: EstadoTexto | null;
    /** Categoría, título y alcance provisionales: conviene revisarlos. */
    ubicacionPendiente: boolean;
    categoria: CategoriaBiblioteca;
    version: string;
    bpin: string;
    proyecto: string;
    modalidades: Modalidad[];
    opciones: OpcionVinculacion[];
    fases: FaseProyecto[];
    usos: UsoReferencia[];
  } | null;
  /** Presente en los documentos sincronizados automáticamente desde la ART o el DNP. */
  sincronizacion: {
    fuente: string;
    origenUrl: string | null;
    sincronizadoEn: string | null;
    verificadoEn: string | null;
    retirado: boolean;
  } | null;
};

export type ResumenSincronizacion = {
  fuente: Fuente;
  nombre: string;
  estado: string;
  urlPagina: string;
  ultimaVerificacionEn: string | null;
  ultimoCambioEn: string | null;
  totalDocumentos: number;
  nuevosUltimoCiclo: number;
  actualizadosUltimoCiclo: number;
  error: string | null;
};

export type GrupoBiblioteca = {
  categoria: CategoriaBiblioteca;
  origen: OrigenBiblioteca;
  nombre: string;
  descripcion: string;
  archivos: ArchivoBiblioteca[];
  /** Carpetas de proyecto creadas a mano en esta categoría, aunque estén vacías. */
  carpetas: string[];
};

export type Biblioteca = {
  grupos: GrupoBiblioteca[];
  total: number;
  sincronizaciones: ResumenSincronizacion[];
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
    versionVista: versionVista(doc),
    titulo: doc.titulo,
    descripcion: doc.descripcion,
    archivo: doc.archivo,
    fecha: doc.sincronizacion?.sincronizadoEn ?? doc.agregadoEn ?? null,
    version: doc.version,
    bpin: doc.bpin ?? null,
    proyecto: esCategoriaDeProyecto(categoria) ? (doc.proyecto ?? null) : null,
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
    subido: doc.subido
      ? {
          estado: doc.subido.estado,
          ubicacionPendiente: doc.subido.ubicacionPendiente,
          categoria,
          version: doc.version ?? "",
          bpin: doc.bpin ?? "",
          proyecto: doc.proyecto ?? "",
          modalidades: doc.modalidades ?? [],
          opciones: doc.opciones ?? [],
          fases: doc.fases ?? [],
          usos: doc.usos,
        }
      : null,
    sincronizacion: doc.sincronizacion ?? null,
  };
}

/** El texto extraído entero: los documentos partidos (el Anexo 1) se leen sección por sección. */
async function textoCompleto(doc: DocumentoReferencia) {
  if (doc.ruta) return leerTexto(doc.ruta);
  if (!doc.secciones) return "";
  const partes = await Promise.all(doc.secciones.map((s) => leerTexto(s.ruta)));
  return partes.join("\n\n");
}

/**
 * Los archivos que aplican al filtro, agrupados por su uso (las categorías ya
 * vienen ordenadas por origen). Van todas las categorías, también las vacías:
 * la biblioteca las muestra como carpetas a las que se puede subir.
 */
export async function prepararBiblioteca(filtro: FiltroBiblioteca): Promise<Biblioteca> {
  const [{ documentos }, carpetas, syncs] = await Promise.all([
    obtenerIndiceCompleto(),
    listarCarpetasBiblioteca(),
    listarSincronizacionesBiblioteca(),
  ]);
  const visibles = documentos.filter((d) => aplica(d, filtro));
  const grupos = ORDEN_CATEGORIAS.map((categoria) => ({
    categoria,
    ...CATEGORIAS[categoria],
    docs: visibles.filter((d) => categoriaDe(d) === categoria),
  }));

  return {
    grupos: grupos.map(({ docs, ...g }) => ({
      ...g,
      archivos: docs.map(aArchivo),
      carpetas: esCategoriaDeProyecto(g.categoria)
        ? carpetas.filter((c) => c.categoria === g.categoria).map((c) => c.nombre)
        : [],
    })),
    total: visibles.length,
    sincronizaciones: resumirSincronizaciones(syncs),
  };
}

function resumirSincronizaciones(syncs: Awaited<ReturnType<typeof listarSincronizacionesBiblioteca>>): ResumenSincronizacion[] {
  const syncPorFuente = new Map(syncs.map((s) => [s.fuente, s]));
  return FUENTES.map((fuente) => {
    const config = CONFIG_FUENTES[fuente];
    const sync = syncPorFuente.get(fuente);
    return {
      fuente,
      nombre: config.nombre,
      estado: sync?.estado ?? "inactiva",
      urlPagina: sync?.urlPagina ?? config.urlPagina,
      ultimaVerificacionEn: sync?.ultimaVerificacionEn?.toISOString() ?? null,
      ultimoCambioEn: sync?.ultimoCambioEn?.toISOString() ?? null,
      totalDocumentos: sync?.totalDocumentos ?? 0,
      nuevosUltimoCiclo: sync?.nuevosUltimoCiclo ?? 0,
      actualizadosUltimoCiclo: sync?.actualizadosUltimoCiclo ?? 0,
      error: sync?.error ?? null,
    };
  });
}

/** Detalle completo y texto extraído de un documento de la biblioteca. */
export async function prepararDetalleBiblioteca(id: string): Promise<DetalleDocumentoBiblioteca | null> {
  const doc = await buscarDocumento(id);
  if (!doc) return null;
  return {
    archivo: aArchivo(doc),
    bloques: bloquesDeTexto(await textoCompleto(doc)),
  };
}
