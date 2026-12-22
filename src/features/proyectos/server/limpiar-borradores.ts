import "server-only";
import { enTandas } from "@/lib/en-paralelo";
import { CARPETA_BORRADORES, eliminarArchivos, listarCarpeta } from "@/lib/storage";
import { borradorVencido } from "../domain/borradores";

/** Rutas que se borran por llamada a Storage. */
const TANDA_BORRADO = 500;

/** Carpetas `borradores/<usuarioId>/<borradorId>` cuya última subida ya venció. */
export async function listarBorradoresVencidos(ahora = Date.now()): Promise<string[]> {
  const vencidos: string[] = [];
  for (const usuario of (await listarCarpeta(CARPETA_BORRADORES)).subcarpetas) {
    for (const borrador of (await listarCarpeta(usuario)).subcarpetas) {
      const { archivos } = await listarCarpeta(borrador);
      if (borradorVencido(archivos.map((a) => a.creadoEn), ahora)) vencidos.push(borrador);
    }
  }
  return vencidos;
}

/** Borra los archivos de un borrador. Vuelve a mirar el plazo por si alguien subió algo después de listarlo. */
export async function borrarBorradorVencido(carpeta: string, ahora = Date.now()): Promise<number> {
  const { archivos } = await listarCarpeta(carpeta);
  if (!borradorVencido(archivos.map((a) => a.creadoEn), ahora)) return 0;
  for (const tanda of enTandas(archivos.map((a) => a.ruta), TANDA_BORRADO)) await eliminarArchivos(tanda);
  return archivos.length;
}
