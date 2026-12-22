import "server-only";
import { env } from "@/env";
import { VERSION_VISTA_DOCUMENTOS } from "@/lib/version-vista";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Operaciones sobre el bucket privado de documentos. Usa la llave secreta,
 * así que quien llame debe haber validado la sesión antes.
 */
const bucket = () => createAdminClient().storage.from(env.SUPABASE_STORAGE_BUCKET);

/** Ruta única dentro del bucket: `<proyectoId>/<uuid>-<nombre saneado>`. */
export function rutaDocumento(proyectoId: string, nombre: string) {
  const limpio = nombre.normalize("NFD").replace(/[^\w.\-]+/g, "_");
  return `${proyectoId}/${crypto.randomUUID()}-${limpio}`;
}

/**
 * Ruta de un archivo subido a la biblioteca desde la app:
 * `referencia/app/<uuid>-<nombre saneado>`. Junto a los originales del
 * repositorio (`referencia/<sha256>.<ext>`), sin pisarlos.
 */
export function rutaBiblioteca(nombre: string) {
  const limpio = nombre.normalize("NFD").replace(/[^\w.\-]+/g, "_");
  return `${PREFIJO_BIBLIOTECA}${crypto.randomUUID()}-${limpio}`;
}

export const PREFIJO_BIBLIOTECA = "referencia/app/";

/**
 * Ruta de un archivo sincronizado desde la ART: fija para el mismo documento
 * y el mismo contenido, así un reintento sobrescribe lo que subió el intento
 * anterior en vez de dejar copias sueltas en el bucket.
 */
export function rutaBibliotecaSincronizada(slug: string, sha256: string, nombre: string) {
  const punto = nombre.lastIndexOf(".");
  const extension = punto >= 0 ? nombre.slice(punto).toLowerCase().replace(/[^\w.]+/g, "") : "";
  return `${PREFIJO_BIBLIOTECA}art/${slug}-${sha256.slice(0, 16)}${extension}`;
}
/**
 * Marcador para documentos oficiales de la ART que superan el límite del bucket
 * de producción (50 MB): su texto vive en Postgres y el original se abre/descarga
 * directo desde `origenUrl`.
 */
export const PREFIJO_EXTERNO = "externo/";

export function esRutaExterna(storagePath: string) {
  return storagePath.startsWith(PREFIJO_EXTERNO);
}

export function rutaExternaBiblioteca(slug: string) {
  return `${PREFIJO_EXTERNO}${slug}`;
}


/**
 * Dónde se guarda la miniatura ya dibujada de un archivo de la biblioteca,
 * para no descargar el original cada vez que se muestra la tarjeta. Cada
 * original tiene su propia ruta (un archivo nuevo nunca pisa la de otro), así
 * que la miniatura sirve mientras exista el original.
 */
export function rutaMiniatura(storagePath: string) {
  return `miniaturas/v${VERSION_VISTA_DOCUMENTOS}/${storagePath}.html`;
}

/**
 * Carpeta de los archivos que se suben para que Hugo llene un proyecto que
 * aún no existe. Va por usuario para que nadie lea los de otro. Al crear el
 * proyecto se mueven a su carpeta (ver `moverArchivo`).
 */
export const prefijoBorrador = (usuarioId: string) => `${CARPETA_BORRADORES}/${usuarioId}/`;
export const CARPETA_BORRADORES = "borradores";

/** Ruta única de un archivo de borrador: `borradores/<usuarioId>/<borradorId>/<uuid>-<nombre saneado>`. */
export function rutaBorrador(usuarioId: string, borradorId: string, nombre: string) {
  const limpio = nombre.normalize("NFD").replace(/[^\w.\-]+/g, "_");
  return `${prefijoBorrador(usuarioId)}${borradorId}/${crypto.randomUUID()}-${limpio}`;
}

/** URL firmada para que el navegador suba el archivo directo a Storage. */
export async function crearUrlDeSubida(storagePath: string) {
  const { data, error } = await bucket().createSignedUploadUrl(storagePath);
  if (error) throw new Error(`No se pudo preparar la subida: ${error.message}`);
  return { bucket: env.SUPABASE_STORAGE_BUCKET, storagePath: data.path, token: data.token };
}

/** URL firmada y de corta vida para que el navegador descargue un archivo con su nombre original. */
export async function crearUrlDeDescarga(storagePath: string, nombre: string) {
  const { data, error } = await bucket().createSignedUrl(storagePath, 60, { download: nombre });
  if (error) throw new Error(`No se pudo preparar la descarga de ${storagePath}: ${error.message}`);
  return data.signedUrl;
}

// Una firma nueva cambia la URL y evita que el navegador reutilice la respuesta.
// Se valida la sesión en cada petición. Solo se reutiliza la firma del mismo objeto.
const vistas = new Map<string, { url: string; renovarEn: number }>();
const VIGENCIA_VISTA = 1800;
const MAX_VISTAS = 512;

export async function crearUrlDeVista(storagePath: string) {
  const ahora = Date.now();
  const vista = vistas.get(storagePath);
  if (vista && ahora < vista.renovarEn) return vista.url;
  const { data, error } = await bucket().createSignedUrl(storagePath, VIGENCIA_VISTA);
  if (error) throw new Error(`No se pudo preparar la vista de ${storagePath}: ${error.message}`);
  // Margen para que el visor de PDF pueda pedir rangos durante la apertura.
  vistas.delete(storagePath);
  if (vistas.size >= MAX_VISTAS) vistas.delete(vistas.keys().next().value!);
  vistas.set(storagePath, { url: data.signedUrl, renovarEn: ahora + (VIGENCIA_VISTA - 300) * 1000 });
  return data.signedUrl;
}

export async function descargarDocumento(storagePath: string) {
  const { data, error } = await bucket().download(storagePath);
  if (error) throw new Error(`No se pudo descargar ${storagePath}: ${error.message}`);
  return new Uint8Array(await data.arrayBuffer());
}

/** Sube un archivo que genera el servidor (p. ej. el PDF del documento técnico), reemplazando el que haya. */
export async function subirArchivo(storagePath: string, contenido: Uint8Array, mimeType: string) {
  const { error } = await bucket().upload(storagePath, contenido, { contentType: mimeType, upsert: true });
  if (error) throw new Error(`No se pudo subir ${storagePath}: ${error.message}`);
  vistas.delete(storagePath);
}

export async function moverArchivo(origen: string, destino: string) {
  const { error } = await bucket().move(origen, destino);
  if (error) throw new Error(`No se pudo mover ${origen}: ${error.message}`);
  vistas.delete(origen);
  vistas.delete(destino);
}

/** Lo que hay directamente en una carpeta: sus archivos con la fecha de subida y las rutas de sus subcarpetas. */
export async function listarCarpeta(carpeta: string) {
  const archivos: { ruta: string; creadoEn: number }[] = [];
  const subcarpetas: string[] = [];
  const POR_PAGINA = 1000;
  for (let offset = 0; ; offset += POR_PAGINA) {
    const { data, error } = await bucket().list(carpeta, { limit: POR_PAGINA, offset });
    if (error) throw new Error(`No se pudo listar ${carpeta}: ${error.message}`);
    for (const a of data) {
      const ruta = `${carpeta}/${a.name}`;
      // Las subcarpetas llegan sin id.
      if (a.id && a.created_at) archivos.push({ ruta, creadoEn: Date.parse(a.created_at) });
      else if (!a.id) subcarpetas.push(ruta);
      else throw new Error(`Storage no dio la fecha de ${ruta}`);
    }
    if (data.length < POR_PAGINA) return { archivos, subcarpetas };
  }
}

/** Rutas de los archivos que hay directamente en una carpeta, sin entrar en subcarpetas. */
export async function listarArchivos(carpeta: string) {
  return (await listarCarpeta(carpeta)).archivos.map((a) => a.ruta);
}

export async function eliminarArchivos(storagePaths: string[]) {
  const { error } = await bucket().remove(storagePaths);
  if (error) throw new Error(`No se pudieron borrar los archivos: ${error.message}`);
  for (const ruta of storagePaths) vistas.delete(ruta);
}
