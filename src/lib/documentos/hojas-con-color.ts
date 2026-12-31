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

/** Las hojas de un Excel con sus colores, que en un cronograma son las barras. */
export function hojasConColor(bytes: Uint8Array): HojaConColor[] {
  const libro = XLSX.read(bytes, { type: "array", sheetRows: MAX_FILAS, cellStyles: true });
  return libro.SheetNames.map((nombre) => {
    const hoja = libro.Sheets[nombre];
    if (!hoja["!ref"]) return { nombre, filas: [] };
    const { e } = XLSX.utils.decode_range(hoja["!ref"]);
    const filas = Array.from({ length: e.r + 1 }, (_, r) =>
      Array.from({ length: Math.min(e.c + 1, MAX_COLUMNAS) }, (_, c): Celda => {
        const celda = hoja[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
        return { texto: celda && celda.t !== "z" ? XLSX.utils.format_cell(celda).replace(/\s+/g, " ").trim() : "", color: colorDe(celda) };
      }),
    );
    return { nombre, filas };
  });
}
