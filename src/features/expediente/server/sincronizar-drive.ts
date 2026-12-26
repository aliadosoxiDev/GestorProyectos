import "server-only";
import { huellaArchivo } from "@/lib/documentos/extraer-texto";
import { eliminarArchivos, rutaDocumento, subirArchivo } from "@/lib/storage";
import { listarArchivosDrive } from "../data/listar-archivos-drive";
import { obtenerCarpetaDrive } from "../data/obtener-carpeta-drive";
import { registrarArchivoDrive } from "../data/registrar-archivo-drive";
import { esDesaparicionMasiva, planSincronizacion, tandaDeCopia, type ArchivoEnDrive, type ConversionDrive } from "../domain/drive";
import { MAX_TAMANO_DOCUMENTO } from "../domain/archivos-admitidos";
import { descargarArchivoDrive, ErrorDrive, listarArchivosCarpeta } from "./google-drive";

/** Compara la carpeta de Drive con lo ya copiado al expediente. */
export async function planearSincronizacion(proyectoId: string, carpetaId: string) {
  const [enDrive, copiados] = await Promise.all([listarArchivosCarpeta(carpetaId), listarArchivosDrive(proyectoId)]);
  const plan = planSincronizacion(enDrive, copiados);
  const activos = copiados.filter((c) => c.vigente && c.estado === "activo").length;
  return { ...plan, desaparicionMasiva: esDesaparicionMasiva(plan.desaparecidos.length, activos) };
}

/** Tope para mirar la carpeta mientras una persona espera la respuesta. */
const LIMITE_CONSULTA_MS = 10_000;

/**
 * Si la carpeta de Drive tiene algo que cambiaría el expediente y todavía no
 * se ha copiado: archivos nuevos, con otro contenido o con otro nombre. No
 * cuenta las descargas que fallaron hace poco ni los archivos que ya no
 * aparecen, porque sincronizar otra vez no cambiaría lo que leen los agentes.
 * Sin acceso a la carpeta vale lo copiado. Si Drive no responde, true: no se
 * puede afirmar que el expediente está al día.
 */
export async function hayCambiosSinCopiar(proyectoId: string): Promise<boolean> {
  const carpeta = await obtenerCarpetaDrive(proyectoId);
  if (!carpeta || carpeta.estado === "pausada") return false;
  let reloj: NodeJS.Timeout | undefined;
  try {
    const limite = new Promise<never>((_, rechazar) => {
      reloj = setTimeout(() => rechazar(new Error("Drive tardó demasiado en responder")), LIMITE_CONSULTA_MS);
    });
    const [enDrive, copiados] = await Promise.race([
      Promise.all([listarArchivosCarpeta(carpeta.carpetaId), listarArchivosDrive(proyectoId)]),
      limite,
    ]);
    const plan = planSincronizacion(enDrive, copiados);
    const rutas = new Map(copiados.map((c) => [c.archivoId, c.ruta]));
    return tandaDeCopia(plan, carpeta.omitidos, 1, new Date()).tanda.length > 0 || plan.metadatos.some((m) => rutas.get(m.archivoId) !== m.ruta);
  } catch (err) {
    if (err instanceof ErrorDrive && err.sinAcceso) return false;
    console.warn("sincronizar-drive: no se pudo comprobar si la carpeta cambió:", err);
    return true;
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * Vuelve a leer la carpeta y deja solo los archivos que siguen sin aparecer:
 * un listado incompleto o una carpeta que alguien estaba moviendo no debe
 * marcarlos como eliminados. Ninguno si entre tanto la carpeta se pausó, se
 * desvinculó o se cambió por otra.
 */
export async function confirmarDesaparecidos(proyectoId: string, carpetaId: string, archivoIds: readonly string[]): Promise<string[]> {
  const carpeta = await obtenerCarpetaDrive(proyectoId);
  if (carpeta?.carpetaId !== carpetaId || carpeta.estado !== "activa") return [];
  const { desaparecidos } = await planearSincronizacion(proyectoId, carpetaId);
  const siguenSinAparecer = new Set(desaparecidos.map((d) => d.archivoId));
  return archivoIds.filter((id) => siguenSinAparecer.has(id));
}

/**
 * Copia un archivo de la carpeta al expediente: lo descarga (o lo exporta si
 * es de Google), lo sube a Storage y lo registra como documento nuevo o como
 * versión nueva. Si el contenido no cambió, o el equipo quitó el documento o
 * desvinculó la carpeta mientras tanto, quita la copia subida. Devuelve la versión creada para
 * extraer su texto, o null si no creó ninguna.
 */
export async function copiarArchivoDrive(
  proyectoId: string,
  carpetaId: string,
  archivo: ArchivoEnDrive & ConversionDrive & { reemplazaA?: string },
): Promise<{ versionId: string | null }> {
  const contenido = await descargarArchivoDrive(archivo.id, archivo.exportarComo);
  if (contenido.byteLength > MAX_TAMANO_DOCUMENTO) throw new Error("Pesa más de 50 MB");

  const storagePath = rutaDocumento(proyectoId, archivo.ruta.split("/").at(-1) ?? archivo.nombre);
  await subirArchivo(storagePath, contenido, archivo.mimeType);
  const registrado = await registrarArchivoDrive({
    proyectoId,
    carpetaId,
    archivoId: archivo.id,
    reemplazaA: archivo.reemplazaA,
    ruta: archivo.ruta,
    nombre: archivo.nombre,
    versionDrive: archivo.version,
    md5: archivo.md5,
    storagePath,
    mimeType: archivo.mimeType,
    tamanoBytes: contenido.byteLength,
    sha256: huellaArchivo(contenido),
  });

  if ("descartado" in registrado || registrado.igual) {
    await eliminarArchivos([storagePath]).catch((err: unknown) =>
      console.error(`sincronizar-drive: no se pudo quitar la copia sin usar de ${archivo.ruta}:`, err),
    );
    return { versionId: null };
  }
  return { versionId: registrado.versionId };
}
