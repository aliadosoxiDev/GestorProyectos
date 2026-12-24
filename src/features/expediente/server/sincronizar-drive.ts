import "server-only";
import { huellaArchivo } from "@/lib/documentos/extraer-texto";
import { eliminarArchivos, rutaDocumento, subirArchivo } from "@/lib/storage";
import { listarArchivosDrive } from "@/features/expediente/data/listar-archivos-drive";
import { registrarArchivoDrive } from "@/features/expediente/data/registrar-archivo-drive";
import { planSincronizacion, type ArchivoEnDrive, type ConversionDrive } from "@/features/expediente/domain/drive";
import { MAX_TAMANO_DOCUMENTO } from "@/features/expediente/domain/archivos-admitidos";
import { descargarArchivoDrive, listarArchivosCarpeta } from "./google-drive";

/** Compara la carpeta de Drive con lo ya copiado al expediente. */
export async function planearSincronizacion(proyectoId: string, carpetaId: string) {
  const [enDrive, copiados] = await Promise.all([listarArchivosCarpeta(carpetaId), listarArchivosDrive(proyectoId)]);
  return planSincronizacion(enDrive, copiados);
}

/**
 * Copia un archivo de la carpeta al expediente: lo descarga (o lo exporta si
 * es de Google), lo sube a Storage y lo registra como documento nuevo o como
 * versión nueva. Si el contenido no cambió, o el equipo quitó el documento
 * mientras tanto, quita la copia subida. Devuelve la versión creada para
 * extraer su texto, o null si no creó ninguna.
 */
export async function copiarArchivoDrive(proyectoId: string, archivo: ArchivoEnDrive & ConversionDrive): Promise<{ versionId: string | null }> {
  const contenido = await descargarArchivoDrive(archivo.id, archivo.exportarComo);
  if (contenido.byteLength > MAX_TAMANO_DOCUMENTO) throw new Error("Pesa más de 50 MB");

  const storagePath = rutaDocumento(proyectoId, archivo.ruta.split("/").at(-1) ?? archivo.nombre);
  await subirArchivo(storagePath, contenido, archivo.mimeType);
  const registrado = await registrarArchivoDrive({
    proyectoId,
    archivoId: archivo.id,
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
