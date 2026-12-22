/**
 * Capas de mapa en formato shapefile (ArcGIS, QGIS). Una capa son varios
 * archivos que se llaman igual (`Area.shp`, `Area.dbf`, `Area.prj`) y solo
 * sirven juntos: al expediente entran en un solo .zip.
 */

/** Tipo con que se guarda el .zip de una capa. Es propio, para no admitir cualquier .zip. */
export const MIME_CAPA = "application/x-shapefile+zip";

/** Archivos que forman una capa. El .shp tiene la geometría y es el único indispensable para leerla. */
export const EXTENSIONES_CAPA = ["shp", "shx", "dbf", "prj", "cpg", "sbn", "sbx", "qix", "qpj", "shp.xml"] as const;

const PIEZA = new RegExp(`^(.+?)\\.(${EXTENSIONES_CAPA.map((e) => e.replace(".", "\\.")).join("|")})$`, "i");

/** Nombre de la capa y extensión de uno de sus archivos, o null si el archivo no es de una capa. */
export function piezaDeCapa(nombre: string): { capa: string; extension: string } | null {
  const partes = nombre.match(PIEZA);
  return partes ? { capa: partes[1]!, extension: partes[2]!.toLowerCase() } : null;
}

export type GrupoCapa<T> = { nombre: string; archivos: T[]; extensiones: string[] };

/**
 * Separa los archivos de capas del resto y los junta por carpeta y nombre: en
 * dos carpetas puede haber dos capas distintas que se llaman igual.
 */
export function agruparCapas<T extends { name: string }>(
  archivos: readonly T[],
  carpetaDe: (archivo: T) => string,
): { capas: GrupoCapa<T>[]; resto: T[] } {
  const grupos = new Map<string, GrupoCapa<T>>();
  const resto: T[] = [];
  for (const archivo of archivos) {
    const pieza = piezaDeCapa(archivo.name);
    if (!pieza) {
      resto.push(archivo);
      continue;
    }
    const clave = `${carpetaDe(archivo)}/${pieza.capa.toLowerCase()}`;
    const grupo = grupos.get(clave) ?? { nombre: pieza.capa, archivos: [], extensiones: [] };
    grupo.archivos.push(archivo);
    grupo.extensiones.push(pieza.extension);
    grupos.set(clave, grupo);
  }
  return { capas: [...grupos.values()], resto };
}
