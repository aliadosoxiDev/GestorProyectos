import "server-only";
import * as XLSX from "xlsx";
import { tieneRelleno } from "./texto-office";

/** `color` identifica el relleno, para distinguir la barra del fondo: null si no tiene o es blanco. */
export type Celda = { texto: string; color: string | null };
/** Una hoja con el texto que muestra cada celda y su color. Las filas empiezan en la primera de la hoja. */
export type HojaConColor = { nombre: string; filas: Celda[][] };

/** Un cronograma cabe de sobra: el límite evita recorrer hojas con formato hasta el final. */
const MAX_FILAS = 600;
const MAX_COLUMNAS = 400;

function colorDe(celda: XLSX.CellObject | undefined): string | null {
  if (!tieneRelleno(celda)) return null;
  const { rgb, theme, tint } = (celda!.s as { fgColor?: { rgb?: string; theme?: number; tint?: number } }).fgColor ?? {};
  return rgb ?? `tema ${theme ?? ""} ${tint ?? 0}`;
}

/**
 * En unas celdas combinadas se ve el color de la primera. Las demás guardan el
 * que quieran: Excel les deja el mismo y openpyxl se lo quita al guardar.
 */
function primeraDeCombinadas(hoja: XLSX.WorkSheet): Map<string, string> {
  const primeras = new Map<string, string>();
  for (const { s, e } of hoja["!merges"] ?? []) {
    const primera = XLSX.utils.encode_cell(s);
    for (let r = s.r; r <= Math.min(e.r, MAX_FILAS); r++) for (let c = s.c; c <= Math.min(e.c, MAX_COLUMNAS); c++) primeras.set(XLSX.utils.encode_cell({ r, c }), primera);
  }
  return primeras;
}

/** Las hojas de un Excel con sus colores, que en un cronograma son las barras. */
export function hojasConColor(bytes: Uint8Array): HojaConColor[] {
  const libro = XLSX.read(bytes, { type: "array", sheetRows: MAX_FILAS, cellStyles: true });
  return libro.SheetNames.map((nombre) => {
    const hoja = libro.Sheets[nombre];
    if (!hoja["!ref"]) return { nombre, filas: [] };
    const { e } = XLSX.utils.decode_range(hoja["!ref"]);
    const primeras = primeraDeCombinadas(hoja);
    const filas = Array.from({ length: e.r + 1 }, (_, r) =>
      Array.from({ length: Math.min(e.c + 1, MAX_COLUMNAS) }, (_, c): Celda => {
        const direccion = XLSX.utils.encode_cell({ r, c });
        const celda = hoja[direccion] as XLSX.CellObject | undefined;
        return { texto: celda && celda.t !== "z" ? XLSX.utils.format_cell(celda).replace(/\s+/g, " ").trim() : "", color: colorDe(hoja[primeras.get(direccion) ?? direccion]) };
      }),
    );
    return { nombre, filas };
  });
}
