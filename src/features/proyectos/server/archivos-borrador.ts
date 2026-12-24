import "server-only";
import { descargarDocumento } from "@/lib/storage";
import { conversionDrive } from "@/features/expediente/domain/drive";
import { descargarArchivoDrive, listarArchivosCarpeta } from "@/features/expediente/server/google-drive";

/**
 * Un archivo de un proyecto que todavía no existe: subido al borrador o en la
 * carpeta de Drive elegida. No hay fila en la base de datos ni texto guardado:
 * se descarga y se extrae cuando alguien lo necesita.
 */
export type FuenteBorrador = { nombre: string; mimeType: string; descargar: () => Promise<Uint8Array> };

/** Cuánto sirve la lista de una carpeta. Recorrer las subcarpetas en cada turno de la entrevista haría esperar a la persona. */
const VIGENCIA_LISTA_MS = 5 * 60_000;
const MAX_LISTAS = 20;
const listas = new Map<string, { vence: number; archivos: Promise<FuenteBorrador[]> }>();

async function listarDrive(carpetaId: string): Promise<FuenteBorrador[]> {
  return (await listarArchivosCarpeta(carpetaId)).flatMap((archivo) => {
    const conversion = conversionDrive(archivo);
    if ("omitir" in conversion) return [];
    return [{
      nombre: conversion.nombre,
      mimeType: conversion.mimeType,
      descargar: () => descargarArchivoDrive(archivo.id, conversion.exportarComo),
    }];
  });
}

/** Los archivos admitidos de la carpeta. Lanza `ErrorDrive` si no se puede listar, y un fallo no se guarda. */
export function archivosDeCarpeta(carpetaId: string, { reciente = false } = {}): Promise<FuenteBorrador[]> {
  const guardada = listas.get(carpetaId);
  if (!reciente && guardada && guardada.vence > Date.now()) return guardada.archivos;
  const archivos = listarDrive(carpetaId);
  listas.delete(carpetaId);
  listas.set(carpetaId, { vence: Date.now() + VIGENCIA_LISTA_MS, archivos });
  if (listas.size > MAX_LISTAS) listas.delete(listas.keys().next().value!);
  archivos.catch(() => {
    if (listas.get(carpetaId)?.archivos === archivos) listas.delete(carpetaId);
  });
  return archivos;
}

/** Los archivos subidos al borrador. Quien llama ya comprobó que son del usuario. */
export const archivosSubidos = (archivos: readonly { nombre: string; mimeType: string; storagePath: string }[]): FuenteBorrador[] =>
  archivos.map((a) => ({ nombre: a.nombre, mimeType: a.mimeType, descargar: () => descargarDocumento(a.storagePath) }));
