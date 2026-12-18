import "server-only";
import type { CategoriaBiblioteca } from "@/db/schema";
import { listarDocumentosBiblioteca, type FilaBiblioteca } from "../data/listar-documentos-biblioteca";
import { obtenerDocumentoSubidoPorSlug } from "../data/obtener-documento-subido-por-slug";
import { obtenerTextoBiblioteca } from "../data/obtener-texto-biblioteca";
import { obtenerTextosBiblioteca } from "../data/obtener-textos-biblioteca";
import { documentoPorId, INDICE, leerTextoReferencia, type DocumentoReferencia, type IndiceReferencia } from "./referencia";

/**
 * La biblioteca completa: el índice del repositorio (`contenido/referencia/`) más
 * los archivos que el equipo sube desde la app. Por ahora los subidos solo los
 * lee Hugo: el evaluador y los catálogos de requisitos siguen con el índice del
 * repositorio (`INDICE`), que entra en su huella y en su caché.
 */

const TIPO_DE_CATEGORIA: Record<CategoriaBiblioteca, DocumentoReferencia["tipo"]> = {
  normativa: "normativa",
  listas: "lista",
  plantillas: "plantilla",
  certificados: "plantilla",
  diagnosticos: "ejemplo",
  conceptos: "concepto",
  aprobados: "ejemplo",
  observaciones: "concepto",
  propios: "ejemplo",
  precios: "normativa",
};

const PREFIJO_APP = "app/";

/**
 * Tiempo máximo que un archivo puede seguir sin estado desde su último avance.
 * La extracción y la clasificación tardan segundos o pocos minutos; si Inngest
 * nunca recibió o nunca procesó el evento (la función no está sincronizada, el
 * servidor de Inngest está apagado), el archivo se quedaría "leyendo" para
 * siempre y la pantalla refrescándose. Pasado este plazo se muestra como dañado
 * y se pide subirlo otra vez.
 */
const MAX_LEYENDO_MS = 10 * 60 * 1000;

/**
 * El estado que se muestra: null solo mientras está dentro del plazo. El plazo
 * cuenta desde `updatedAt`, que avanza al guardar el texto extraído: así la
 * clasificación de Hugo tiene su propio margen y un archivo que sí avanza no
 * se da por dañado (ni deja subirlo otra vez como si no existiera).
 */
export function estadoVisible(fila: Pick<FilaBiblioteca, "estado" | "updatedAt">, ahora = Date.now()) {
  if (fila.estado !== null) return fila.estado;
  return ahora - fila.updatedAt.getTime() > MAX_LEYENDO_MS ? "danado" : null;
}

/** Un archivo subido desde la app o sincronizado desde la ART, con la forma de los del índice. */
export function documentoDeFila(fila: FilaBiblioteca, ahora = Date.now(), heredado?: DocumentoReferencia): DocumentoReferencia {
  return {
    id: fila.slug,
    titulo: fila.titulo,
    tipo: TIPO_DE_CATEGORIA[fila.categoria],
    categoria: fila.categoria,
    version: fila.version,
    ...(fila.bpin ? { bpin: fila.bpin } : {}),
    ...(fila.proyecto ? { proyecto: fila.proyecto } : {}),
    usos: heredado?.usos ?? ["chat"],
    ...(fila.modalidades?.length ? { modalidades: fila.modalidades } : {}),
    ...(fila.opciones?.length ? { opciones: fila.opciones } : {}),
    ...(fila.fases?.length ? { fases: fila.fases } : {}),
    descripcion: fila.descripcion,
    archivo: fila.archivo,
    sha256: fila.sha256 ?? "",
    tokens: fila.tokens,
    ...(fila.estado === "texto" ? { ruta: `${PREFIJO_APP}${fila.id}` } : {}),
    subido: {
      storagePath: fila.storagePath,
      mimeType: fila.mimeType,
      estado: estadoVisible(fila, ahora),
      ubicacionPendiente: fila.ubicacionPendiente,
    },
    ...(fila.fuenteExterna
      ? {
          sincronizacion: {
            fuente: fila.fuenteExterna,
            origenUrl: fila.origenUrl ?? null,
            sincronizadoEn: fila.sincronizadoEn?.toISOString() ?? null,
            verificadoEn: fila.verificadoEn?.toISOString() ?? null,
            retirado: fila.retiradoDeFuente,
          },
        }
      : {}),
  };
}

/**
 * Repositorio y app juntos. Los documentos sincronizados desde una fuente
 * oficial (`fuenteExterna`) reemplazan a la copia estática del repositorio si
 * comparten `id`, heredando sus usos. Un archivo subido a mano que choque con
 * un id existente no entra.
 */
export function unirIndice(indice: IndiceReferencia, filas: FilaBiblioteca[]): IndiceReferencia {
  const ahora = Date.now();
  const sincronizadosPorSlug = new Map<string, FilaBiblioteca>();
  for (const fila of filas) {
    if (fila.fuenteExterna) sincronizadosPorSlug.set(fila.slug, fila);
  }

  const documentos: DocumentoReferencia[] = [];
  const ids = new Set<string>();

  for (const doc of indice.documentos) {
    const sync = sincronizadosPorSlug.get(doc.id);
    if (sync) {
      documentos.push(documentoDeFila(sync, ahora, doc));
      sincronizadosPorSlug.delete(doc.id);
    } else {
      documentos.push(doc);
    }
    ids.add(doc.id);
  }

  for (const fila of filas) {
    if (fila.fuenteExterna) {
      if (sincronizadosPorSlug.has(fila.slug)) {
        documentos.push(documentoDeFila(fila, ahora));
        ids.add(fila.slug);
        sincronizadosPorSlug.delete(fila.slug);
      }
      continue;
    }
    if (!ids.has(fila.slug)) {
      documentos.push(documentoDeFila(fila, ahora));
      ids.add(fila.slug);
    }
  }

  return { documentos };
}

/**
 * El índice que consulta Hugo. Los subidos sin texto (se está extrayendo, o es
 * un escaneado) quedan por fuera: no tendría nada que leer.
 */
export async function obtenerIndice(): Promise<IndiceReferencia> {
  const filas = await listarDocumentosBiblioteca();
  return unirIndice(
    INDICE,
    filas.filter((f) => f.estado === "texto"),
  );
}

/** Todos los archivos, con los subidos que aún no tienen texto: los que muestra la pantalla de la biblioteca. */
export async function obtenerIndiceCompleto(): Promise<IndiceReferencia> {
  return unirIndice(INDICE, await listarDocumentosBiblioteca());
}

/** Un documento del repositorio o subido desde la app, tenga o no texto. */
export async function buscarDocumento(id: string): Promise<DocumentoReferencia | null> {
  const delRepositorio = documentoPorId(id);
  const fila = await obtenerDocumentoSubidoPorSlug(id);
  if (fila?.fuenteExterna) return documentoDeFila(fila, Date.now(), delRepositorio ?? undefined);
  if (delRepositorio) return delRepositorio;
  return fila ? documentoDeFila(fila) : null;
}

/** Texto de una pieza: del disco si es del repositorio, de la base si se subió desde la app. */
export async function leerTexto(ruta: string): Promise<string> {
  if (!ruta.startsWith(PREFIJO_APP)) return leerTextoReferencia(ruta);
  const id = ruta.slice(PREFIJO_APP.length);
  const texto = await obtenerTextoBiblioteca(id);
  if (texto === null) throw new Error(`El archivo ${id} de la biblioteca ya no tiene texto`);
  return texto;
}

/**
 * Textos de varias piezas a la vez, por ruta: los del repositorio salen del
 * caché en memoria y los subidos desde la app, de una sola consulta (no una
 * por archivo, que con decenas de subidos agota el pool de conexiones). Una
 * pieza retirada entre leer el índice y su texto no viene en el mapa.
 */
export async function leerTextos(rutas: string[]): Promise<Map<string, string>> {
  const delRepositorio = rutas.filter((r) => !r.startsWith(PREFIJO_APP));
  const ids = rutas.filter((r) => r.startsWith(PREFIJO_APP)).map((r) => r.slice(PREFIJO_APP.length));
  const [repositorio, subidos] = await Promise.all([
    Promise.all(delRepositorio.map(async (ruta) => [ruta, await leerTextoReferencia(ruta).catch(() => null)] as const)),
    obtenerTextosBiblioteca(ids),
  ]);
  const textos = new Map<string, string>();
  for (const [ruta, texto] of repositorio) if (texto !== null) textos.set(ruta, texto);
  for (const [id, texto] of subidos) textos.set(`${PREFIJO_APP}${id}`, texto);
  return textos;
}
