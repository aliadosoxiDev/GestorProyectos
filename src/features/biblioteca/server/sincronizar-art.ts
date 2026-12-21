import "server-only";
import type { EstadoTexto } from "@/db/schema";
import { estimarTokens } from "@/lib/ai/partes-documento";
import { leerConTope } from "@/lib/leer-con-tope";
import { extraerTexto, huellaArchivo, VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { eliminarArchivos, esRutaExterna, rutaBibliotecaSincronizada, rutaExternaBiblioteca, rutaMiniatura, subirArchivo } from "@/lib/storage";
import { guardarDocumentoSincronizado } from "../data/guardar-documento-sincronizado";
import { listarDocumentosFuente, type DocumentoFuente } from "../data/listar-documentos-fuente";
import { marcarDocumentosVerificados, type MetadatosVerificados } from "../data/marcar-documentos-verificados";
import {
  clasificarAnexoArt,
  extraerEnlacesArt,
  FUENTE_ART_OXI_R,
  type ClasificacionAnexoArt,
  type EnlaceArt,
} from "../domain/anexos-art";
import { esAnexo1 } from "@/features/referencia/domain/anexo-1";
import { seccionesDe } from "./secciones";
import { CONFIG_FUENTES, DNP, enlacesDnp, type Fuente } from "../domain/fuentes";
import { prepararCatalogo } from "./catalogos-dnp";

const USER_AGENT = "AliadosOxi-GestorProyectos/1.0 (+https://www.renovacionterritorio.gov.co)";
const TIMEOUT_PAGINA_MS = 20_000;
const TIMEOUT_HEAD_MS = 15_000;
const TIMEOUT_DESCARGA_MS = 120_000;
/** Tope de archivo por objeto en Supabase Storage de producción (50 MB). */
const MAX_BYTES_STORAGE = 50 * 1024 * 1024;
/** Tope en memoria para descargar y extraer texto de PDFs oficiales grandes (como el instructivo PIIP de ~59 MB). */
const MAX_BYTES_ANEXO = 100 * 1024 * 1024;
const MIN_ENLACES_ESPERADOS = 5;
const HEAD_CONCURRENCIA = 6;

const MIME_POR_EXTENSION: Record<string, string> = {
  ".pdf": "application/pdf",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
};

function inferirMimeType(archivo: string, contentType: string | null): string {
  const limpio = contentType?.split(";")[0]?.trim().toLowerCase();
  if (limpio && limpio !== "application/octet-stream" && limpio !== "binary/octet-stream") {
    return limpio;
  }
  const punto = archivo.lastIndexOf(".");
  const ext = punto >= 0 ? archivo.slice(punto).toLowerCase() : "";
  return MIME_POR_EXTENSION[ext] ?? "application/octet-stream";
}

async function consultarCabeceras(url: string): Promise<{ etag: string | null; lastModified: string | null }> {
  try {
    const res = await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_HEAD_MS),
    });
    if (!res.ok) return { etag: null, lastModified: null };
    return {
      etag: res.headers.get("etag")?.trim() || null,
      lastModified: res.headers.get("last-modified")?.trim() || null,
    };
  } catch {
    return { etag: null, lastModified: null };
  }
}

function coincideCabecera(
  existente: Pick<DocumentoFuente, "origenUrl" | "origenEntidadId" | "origenEtag" | "origenLastModified" | "estado">,
  enlace: EnlaceArt,
  cabeceras: { etag: string | null; lastModified: string | null },
): boolean {
  if (existente.estado !== "texto" && existente.estado !== "sin_texto" && existente.estado !== "no_legible") {
    return false;
  }
  if (existente.origenUrl !== enlace.url) return false;
  if (enlace.entidadId && existente.origenEntidadId && existente.origenEntidadId !== enlace.entidadId) {
    return false;
  }
  const tieneEtag = Boolean(cabeceras.etag && existente.origenEtag);
  const tieneLastMod = Boolean(cabeceras.lastModified && existente.origenLastModified);
  if (!tieneEtag && !tieneLastMod) return false;
  if (tieneEtag && cabeceras.etag !== existente.origenEtag) return false;
  if (tieneLastMod && cabeceras.lastModified !== existente.origenLastModified) return false;
  return true;
}

export type AnexoPorDescargar = {
  enlace: EnlaceArt;
  clasificacion: ClasificacionAnexoArt;
  etag: string | null;
  lastModified: string | null;
  existenteId: string | null;
  sha256Anterior: string | null;
  estadoAnterior: EstadoTexto | null;
};

export type PlanSincronizacion = {
  fuente: Fuente;
  totalEnPagina: number;
  porDescargar: AnexoPorDescargar[];
  vigentes: MetadatosVerificados[];
  retirados: string[];
};

/**
 * Lee la página oficial para la fuente indicada, compara los enlaces
 * contra lo guardado en `documentos_biblioteca` y determina qué archivos descargar.
 */
export async function planearSincronizacion(fuente: Fuente = FUENTE_ART_OXI_R): Promise<PlanSincronizacion> {
  const { urlPagina, nombre } = CONFIG_FUENTES[fuente];
  const res = await fetch(urlPagina, {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml" },
    signal: AbortSignal.timeout(TIMEOUT_PAGINA_MS),
  });
  if (!res.ok) {
    throw new Error(`La página oficial (${nombre}) respondió con estado ${res.status}`);
  }
  const html = await res.text();
  if (fuente === DNP) {
    const enlaces = enlacesDnp(html);
    const existentes = await listarDocumentosFuente(fuente);
    // Se comprueba la huella de ambos Excel aunque SharePoint repita las cabeceras.
    const porDescargar = enlaces.map(({ url, slug, archivo, titulo, descripcion }): AnexoPorDescargar => {
      const previo = existentes.find((d) => d.slug === slug);
      return {
        enlace: { url, archivo, titulo, entidadId: null, esAnexo: false },
        clasificacion: {
          slug, titulo, descripcion, categoria: "normativa", version: null,
          modalidades: ["oxi_reconstruccion", "oxi_tradicional"], opciones: null, fases: null, usos: ["chat"],
        },
        etag: null, lastModified: null, existenteId: previo?.id ?? null,
        sha256Anterior: previo?.sha256 ?? null, estadoAnterior: previo?.estado ?? null,
      };
    });
    return { fuente, totalEnPagina: enlaces.length, porDescargar, vigentes: [], retirados: [] };
  }
  const enlaces = extraerEnlacesArt(fuente, html);
  if (enlaces.length < MIN_ENLACES_ESPERADOS) {
    throw new Error(`Solo se encontraron ${enlaces.length} documentos en la página de la ART (${nombre}). Se cancela para proteger la biblioteca.`);
  }

  const existentes = await listarDocumentosFuente(fuente);
  const porSlug = new Map(existentes.map((d) => [d.slug, d]));

  const clasificados = enlaces.map((enlace) => ({
    enlace,
    clasificacion: clasificarAnexoArt(fuente, enlace),
  }));

  // Deduplicar por slug por si la página enlazara dos veces el mismo anexo.
  const unicos: typeof clasificados = [];
  const slugsVistos = new Set<string>();
  for (const item of clasificados) {
    if (slugsVistos.has(item.clasificacion.slug)) continue;
    slugsVistos.add(item.clasificacion.slug);
    unicos.push(item);
  }

  const porDescargar: AnexoPorDescargar[] = [];
  const vigentes: MetadatosVerificados[] = [];

  for (let i = 0; i < unicos.length; i += HEAD_CONCURRENCIA) {
    const lote = unicos.slice(i, i + HEAD_CONCURRENCIA);
    const cabecerasLote = await Promise.all(
      lote.map(({ enlace, clasificacion }) =>
        porSlug.has(clasificacion.slug) ? consultarCabeceras(enlace.url) : Promise.resolve({ etag: null, lastModified: null }),
      ),
    );

    lote.forEach(({ enlace, clasificacion }, j) => {
      const existente = porSlug.get(clasificacion.slug);
      const cabeceras = cabecerasLote[j];
      if (existente && coincideCabecera(existente, enlace, cabeceras)) {
        vigentes.push({
          id: existente.id,
          titulo: clasificacion.titulo,
          origenUrl: enlace.url,
          origenEntidadId: enlace.entidadId,
          origenEtag: cabeceras.etag,
          origenLastModified: cabeceras.lastModified,
        });
      } else {
        porDescargar.push({
          enlace,
          clasificacion,
          etag: cabeceras.etag,
          lastModified: cabeceras.lastModified,
          existenteId: existente?.id ?? null,
          sha256Anterior: existente?.sha256 ?? null,
          estadoAnterior: existente?.estado ?? null,
        });
      }
    });
  }

  const retirados = existentes.filter((d) => !slugsVistos.has(d.slug) && !d.retiradoDeFuente).map((d) => d.id);

  return {
    fuente,
    totalEnPagina: unicos.length,
    porDescargar,
    vigentes,
    retirados,
  };
}

export type ResultadoDescargaAnexo =
  | { resultado: "sin_cambios"; slug: string; documentoId: null }
  | { resultado: "nuevo" | "actualizado"; slug: string; documentoId: string };

/**
 * Descarga un archivo desde la página de la ART, verifica su huella SHA-256 y,
 * si es nuevo o cambió de contenido, extrae su texto, sube el binario a
 * Storage (cuando cabe en el tope de 50 MB de producción; si no, el original
 * se enlaza al portal de la ART) y guarda todo junto. Mientras tanto los
 * agentes siguen leyendo la versión anterior. Si la versión nueva de un
 * documento con texto no se puede leer, o el Anexo 1 no se puede partir por
 * línea de inversión, falla sin tocar nada: la anterior sigue en uso y la
 * pantalla muestra el error de la sincronización.
 */
export async function descargarYGuardarDocumento(
  item: AnexoPorDescargar,
  fuente: Fuente = FUENTE_ART_OXI_R,
): Promise<ResultadoDescargaAnexo> {
  const res = await fetch(item.enlace.url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_DESCARGA_MS),
  });
  if (!res.ok) {
    throw new Error(`Error ${res.status} al descargar ${item.enlace.archivo}`);
  }
  const contenido = await leerConTope(res, item.enlace.archivo, fuente === DNP ? MAX_BYTES_STORAGE : MAX_BYTES_ANEXO);
  if (contenido.byteLength === 0) {
    throw new Error(`El archivo ${item.enlace.archivo} llegó vacío`);
  }

  const sha256 = huellaArchivo(contenido);
  const etag = res.headers.get("etag")?.trim() || item.etag;
  const lastModified = res.headers.get("last-modified")?.trim() || item.lastModified;
  const ahora = new Date();

  if (
    item.existenteId &&
    item.sha256Anterior === sha256 &&
    (item.estadoAnterior === "texto" || item.estadoAnterior === "sin_texto" || item.estadoAnterior === "no_legible")
  ) {
    await marcarDocumentosVerificados({
      vigentes: [
        {
          id: item.existenteId,
          titulo: item.clasificacion.titulo,
          origenUrl: item.enlace.url,
          origenEntidadId: item.enlace.entidadId,
          origenEtag: etag,
          origenLastModified: lastModified,
        },
      ],
      retirados: [],
      ahora,
    });
    return { resultado: "sin_cambios", slug: item.clasificacion.slug, documentoId: null };
  }

  const mimeType = inferirMimeType(item.enlace.archivo, res.headers.get("content-type"));
  const { slug } = item.clasificacion;
  const dnp = fuente === DNP ? prepararCatalogo(slug, item.enlace.archivo, contenido, sha256, ahora) : null;
  const { estado, paginas, texto } = await extraerTexto({ nombre: item.enlace.archivo, mimeType, contenido });
  const secciones = seccionesDe(slug, texto);
  const reemplazaTexto = item.existenteId !== null && item.estadoAnterior === "texto";
  if ((dnp || reemplazaTexto) && estado !== "texto") {
    throw new Error(`La versión nueva de ${item.enlace.archivo} no se pudo leer (${estado}): se mantiene la anterior.`);
  }
  if (reemplazaTexto && esAnexo1(slug) && secciones.length === 0) {
    throw new Error(`La versión nueva de ${item.enlace.archivo} no se pudo partir por línea de inversión: se mantiene la anterior.`);
  }

  const guardarEnExterno = contenido.byteLength > MAX_BYTES_STORAGE;
  const storagePath = guardarEnExterno
    ? rutaExternaBiblioteca(slug)
    : rutaBibliotecaSincronizada(slug, sha256, item.enlace.archivo);
  if (!guardarEnExterno) {
    await subirArchivo(storagePath, contenido, mimeType);
  }

  const guardado = await guardarDocumentoSincronizado({
    slug,
    titulo: item.clasificacion.titulo,
    descripcion: item.clasificacion.descripcion,
    categoria: item.clasificacion.categoria,
    version: dnp?.version ?? item.clasificacion.version,
    catalogo: dnp?.catalogo,
    modalidades: item.clasificacion.modalidades,
    opciones: item.clasificacion.opciones,
    fases: item.clasificacion.fases,
    usos: item.clasificacion.usos,
    archivo: item.enlace.archivo,
    storagePath,
    mimeType,
    tamanoBytes: contenido.byteLength,
    sha256,
    fuenteExterna: fuente,
    origenUrl: item.enlace.url,
    origenEntidadId: item.enlace.entidadId,
    origenEtag: etag,
    origenLastModified: lastModified,
    ahora,
    extraccion: {
      estado,
      versionExtraccion: VERSION_EXTRACCION,
      paginas,
      texto,
      tokens: texto ? estimarTokens(texto) : 0,
      secciones,
    },
  });

  if (guardado.conflicto) {
    if (!guardarEnExterno) {
      await eliminarArchivos([storagePath]).catch((err: unknown) =>
        console.error("descargarYGuardarDocumento: no se pudo borrar la copia que no se usó:", err),
      );
    }
    throw new Error(
      `Ya hay en la biblioteca un archivo con el id ${guardado.slug} de otra fuente. No se reemplazó: cámbiale el id o retíralo si sobra.`,
    );
  }

  if (guardado.storagePathAnterior && guardado.storagePathAnterior !== storagePath && !esRutaExterna(guardado.storagePathAnterior)) {
    await eliminarArchivos([guardado.storagePathAnterior, rutaMiniatura(guardado.storagePathAnterior)]).catch((err: unknown) =>
      console.error("descargarYGuardarDocumento: no se pudo borrar versión anterior en Storage:", err),
    );
  }

  return { resultado: guardado.nuevo ? "nuevo" : "actualizado", slug: guardado.slug, documentoId: guardado.id };
}
