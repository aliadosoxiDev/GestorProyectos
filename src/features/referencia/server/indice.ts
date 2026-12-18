import "server-only";
import type { CategoriaBiblioteca } from "@/db/schema";
import { listarDocumentosBiblioteca, type FilaBiblioteca } from "../data/listar-documentos-biblioteca";
import { listarSeccionesBiblioteca, type FilaSeccion } from "../data/listar-secciones-biblioteca";
import { obtenerDocumentoSubidoPorSlug } from "../data/obtener-documento-subido-por-slug";
import { obtenerTextoBiblioteca } from "../data/obtener-texto-biblioteca";
import { obtenerTextosBiblioteca } from "../data/obtener-textos-biblioteca";
import { obtenerTextosSecciones } from "../data/obtener-textos-secciones";
import type { DocumentoReferencia, IndiceReferencia } from "./referencia";

/**
 * El índice de la biblioteca, armado desde la base: los documentos
 * sincronizados de la ART, los modelos de la firma y los que el equipo sube
 * desde la app. Lo leen Hugo, los agentes y la pantalla de la biblioteca. Se
 * consulta en cada llamada: un documento nuevo o una versión nueva de la ART
 * se ve en la siguiente pregunta.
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

/**
 * Un documento de la base con la forma del índice. Si se lee por secciones
 * (el Anexo 1), no lleva `ruta`: se lee la sección de la línea, nunca entero.
 */
export function documentoDeFila(fila: FilaBiblioteca, secciones: readonly FilaSeccion[] = [], ahora = Date.now()): DocumentoReferencia {
  const conTexto = fila.estado === "texto";
  const partes = conTexto
    ? secciones.map((s) => ({
        id: s.seccion,
        titulo: s.titulo,
        paginas: [s.paginaDesde, s.paginaHasta] as [number, number],
        tokens: s.tokens,
        ruta: `${PREFIJO_APP}${fila.id}/${s.seccion}`,
      }))
    : [];
  return {
    id: fila.slug,
    titulo: fila.titulo,
    tipo: TIPO_DE_CATEGORIA[fila.categoria],
    categoria: fila.categoria,
    version: fila.version,
    ...(fila.bpin ? { bpin: fila.bpin } : {}),
    ...(fila.proyecto ? { proyecto: fila.proyecto } : {}),
    usos: fila.usos?.length ? fila.usos : ["chat"],
    ...(fila.modalidades?.length ? { modalidades: fila.modalidades } : {}),
    ...(fila.opciones?.length ? { opciones: fila.opciones } : {}),
    ...(fila.fases?.length ? { fases: fila.fases } : {}),
    descripcion: fila.retiradoDeFuente
      ? `${fila.descripcion} La ART ya no lo publica en su página: puede no estar vigente.`
      : fila.descripcion,
    archivo: fila.archivo,
    sha256: fila.sha256 ?? "",
    tokens: fila.tokens,
    ...(partes.length > 0 ? { secciones: partes } : conTexto ? { ruta: `${PREFIJO_APP}${fila.id}` } : {}),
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

/** Las filas con sus secciones, en el orden de la base (del más antiguo al más reciente). */
export function armarIndice(filas: readonly FilaBiblioteca[], secciones: readonly FilaSeccion[]): IndiceReferencia {
  const porDocumento = new Map<string, FilaSeccion[]>();
  for (const s of secciones) porDocumento.set(s.documentoId, [...(porDocumento.get(s.documentoId) ?? []), s]);
  const ahora = Date.now();
  return { documentos: filas.map((f) => documentoDeFila(f, porDocumento.get(f.id), ahora)) };
}

/**
 * El índice que consultan Hugo y los agentes. Los que no tienen texto (se
 * está extrayendo, o es un escaneado) quedan por fuera: no tendrían nada que
 * leer.
 */
export async function obtenerIndice(): Promise<IndiceReferencia> {
  const [filas, secciones] = await Promise.all([listarDocumentosBiblioteca(), listarSeccionesBiblioteca()]);
  return armarIndice(
    filas.filter((f) => f.estado === "texto"),
    secciones,
  );
}

/** Todos los archivos, con los que aún no tienen texto: los que muestra la pantalla de la biblioteca. */
export async function obtenerIndiceCompleto(): Promise<IndiceReferencia> {
  const [filas, secciones] = await Promise.all([listarDocumentosBiblioteca(), listarSeccionesBiblioteca()]);
  return armarIndice(filas, secciones);
}

/** Un documento por su id, tenga o no texto. */
export async function buscarDocumento(id: string): Promise<DocumentoReferencia | null> {
  const fila = await obtenerDocumentoSubidoPorSlug(id);
  if (!fila) return null;
  const secciones = (await listarSeccionesBiblioteca()).filter((s) => s.documentoId === fila.id);
  return documentoDeFila(fila, secciones);
}

/**
 * Si un documento es de referencia: lo sincroniza la ART o lo lee algún
 * agente. Un archivo que el equipo subió solo para Hugo (un proyecto propio,
 * una observación) no lo es: su copia en un expediente es un soporte más.
 */
export function esDeReferencia(doc: Pick<DocumentoReferencia, "usos" | "sincronizacion">) {
  return Boolean(doc.sincronizacion) || doc.usos.some((u) => u !== "chat");
}

/**
 * Los documentos de referencia por su SHA-256, para reconocer el mismo
 * archivo cuando alguien lo sube al expediente. Solo por huella exacta: el
 * nombre no basta, porque una entidad puede llamar "Documento técnico" a su
 * propio documento.
 */
export async function referenciasPorHuella(): Promise<ReadonlyMap<string, DocumentoReferencia>> {
  const { documentos } = await obtenerIndiceCompleto();
  return new Map(documentos.filter((d) => d.sha256 && esDeReferencia(d)).map((d) => [d.sha256, d]));
}

/** `app/<id>` o `app/<id>/<seccion>`. */
function partirRuta(ruta: string): { id: string; seccion: string | null } {
  if (!ruta.startsWith(PREFIJO_APP)) throw new Error(`Ruta de la biblioteca inválida: ${ruta}`);
  const [id, seccion] = ruta.slice(PREFIJO_APP.length).split("/", 2);
  return { id, seccion: seccion ?? null };
}

/** Texto de una pieza: un documento entero o una de sus secciones. */
export async function leerTexto(ruta: string): Promise<string> {
  const { id, seccion } = partirRuta(ruta);
  const texto = seccion ? (await obtenerTextosSecciones([{ documentoId: id, seccion }])).get(`${id}/${seccion}`) ?? null : await obtenerTextoBiblioteca(id);
  if (texto === null) throw new Error(`El archivo ${ruta} de la biblioteca ya no tiene texto`);
  return texto;
}

/**
 * Textos de varias piezas a la vez, por ruta, en dos consultas (documentos y
 * secciones) y no una por archivo, que con decenas de piezas agota el pool de
 * conexiones. Una pieza retirada entre leer el índice y su texto no viene en
 * el mapa.
 */
export async function leerTextos(rutas: string[]): Promise<Map<string, string>> {
  const partes = rutas.map((ruta) => ({ ruta, ...partirRuta(ruta) }));
  const enteros = partes.filter((p) => !p.seccion);
  const deSeccion = partes.filter((p) => p.seccion).map((p) => ({ documentoId: p.id, seccion: p.seccion! }));
  const [documentos, secciones] = await Promise.all([
    obtenerTextosBiblioteca(enteros.map((p) => p.id)),
    obtenerTextosSecciones(deSeccion),
  ]);
  const textos = new Map<string, string>();
  for (const [id, texto] of documentos) textos.set(`${PREFIJO_APP}${id}`, texto);
  for (const [llave, texto] of secciones) textos.set(`${PREFIJO_APP}${llave}`, texto);
  return textos;
}
