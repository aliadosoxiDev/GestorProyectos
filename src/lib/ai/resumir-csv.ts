import "server-only";
import { recortarTexto } from "./recortar-texto";

/** Filas de muestra que se envían de un CSV, además del encabezado. */
const FILAS_MUESTRA_CSV = 50;

/**
 * Resume un CSV: filas, columnas y una muestra de las primeras filas. El
 * modelo necesita saber qué datos trae el archivo, no leer cada registro.
 */
export function resumirCsv(texto: string, filasMuestra = FILAS_MUESTRA_CSV): string {
  const lineas = texto.replace(/\r\n?/g, "\n").split("\n");
  while (lineas.length > 0 && lineas.at(-1)!.trim() === "") lineas.pop();
  const [encabezado = "", ...filas] = lineas;
  if (filas.length <= filasMuestra) return recortarTexto(lineas.join("\n"));

  const separador = [",", ";", "\t"].reduce((a, b) => (encabezado.split(b).length > encabezado.split(a).length ? b : a));
  const columnas = encabezado.split(separador).map((c) => c.trim().replace(/^"|"$/g, ""));
  const muestra = [encabezado, ...filas.slice(0, filasMuestra)].join("\n");
  return (
    `[Resumen del CSV: ${filas.length.toLocaleString("es-CO")} filas de datos y ${columnas.length} columnas ` +
    `(${columnas.join(", ")}). Se muestran el encabezado y las primeras ${filasMuestra} filas. ` +
    `No supongas el contenido de las filas restantes.]\n` +
    recortarTexto(muestra)
  );
}
