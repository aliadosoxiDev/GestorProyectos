import "server-only";
import JSZip from "jszip";
import { carpetaGenerados } from "@/features/conversaciones/documentos";
import { xlsxHugo } from "@/features/conversaciones/server/xlsx-hugo";
import { crearUrlDeDescarga, descargarDocumento, subirArchivo } from "@/lib/storage";
import { esDepartamental } from "../domain/catalogo";
import { rutasDelPaquete } from "../domain/paquete";
import type { archivosDelPaquete } from "../data/archivos-del-paquete";

/**
 * El paquete en un zip con la numeración y las carpetas con que se envía a
 * la entidad. Se sube a Storage y se descarga con una URL firmada, porque con
 * doce alcaldes y las cotizaciones puede pasar del límite de una respuesta.
 * Queda en la carpeta de generados del proyecto, que se borra con él, y cada
 * descarga reemplaza la anterior. Se arma aunque el control tenga puntos
 * pendientes: esos son avisos. Null si falta un archivo o no hay nada.
 */
export async function urlZipPaquete(proyectoId: string, paquete: NonNullable<Awaited<ReturnType<typeof archivosDelPaquete>>>) {
  if (paquete.impedimentos.length) return null;
  const entradas = rutasDelPaquete(paquete.archivos, paquete.anexo, esDepartamental(paquete.proyecto));
  if (entradas.length === 0) return null;
  if (new Set(entradas.map(e => e.ruta.toLowerCase())).size !== entradas.length) throw new Error("Hay nombres repetidos en el paquete.");

  const zip = new JSZip();
  await Promise.all(entradas.map(async (e) => zip.file(e.ruta, await ("libro" in e ? xlsxHugo(e.libro) : descargarDocumento(e.storagePath)))));
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });

  const ruta = `${carpetaGenerados(proyectoId)}/paquete-certificados.zip`;
  await subirArchivo(ruta, bytes, "application/zip");
  return crearUrlDeDescarga(ruta, "Certificados OXI-R.zip");
}
