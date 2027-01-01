import "server-only";
import { tool } from "ai";
import * as XLSX from "xlsx";
import { z } from "zod";
import type { DocumentoExpediente } from "@/db/expediente";
import { claveEncabezado, encabezadosDelLibro, type FormulaHoja, type Hoja } from "@/lib/libros";
import { descargarDocumento } from "@/lib/storage";

export const HOJA_DE_CALCULO = /\.(xlsx|xlsm|xls|csv)$/i;

/** El documento del expediente por su nombre exacto o, si no, por una parte única del nombre. */
export function documentoPorNombre<D extends Pick<DocumentoExpediente, "nombre">>(documentos: readonly D[], nombre: string): D | null {
  const exacto = documentos.filter((d) => d.nombre === nombre);
  if (exacto.length) return exacto.length === 1 ? exacto[0] : null;
  const buscado = claveEncabezado(nombre.replace(HOJA_DE_CALCULO, ""));
  const parecidos = documentos.filter((d) => claveEncabezado(d.nombre).includes(buscado));
  return parecidos.length === 1 ? parecidos[0] : null;
}

/** Las hojas del libro con sus valores crudos: los códigos largos llegan como número, no como texto ya formateado. */
const hojasDe = async (documento: Pick<DocumentoExpediente, "storagePath">) => hojasDeLibro(await descargarDocumento(documento.storagePath));

/** Las hojas de un libro ya descargado. */
export function hojasDeLibro(bytes: Uint8Array): Hoja[] {
  const libro = XLSX.read(bytes, { type: "array", cellDates: true, sheetStubs: true });
  return libro.SheetNames.map((nombre) => {
    const hoja = libro.Sheets[nombre];
    const rango = XLSX.utils.decode_range(hoja["!ref"] ?? "A1");
    const formulas: FormulaHoja[] = [];
    for (const [celda, cruda] of Object.entries(hoja)) {
      if (celda.startsWith("!")) continue;
      const c = cruda as XLSX.CellObject;
      if (typeof c.f === "string" && c.f.trim()) formulas.push({ celda, formula: c.f });
    }
    return {
      nombre,
      // Las filas y columnas salen desde donde empieza el rango usado de la hoja, no desde A1.
      filasAntes: rango.s.r,
      ...(rango.s.c > 0 && { columnasAntes: rango.s.c }),
      filas: XLSX.utils.sheet_to_json<Hoja["filas"][number]>(hoja, { header: 1, raw: true, defval: null, blankrows: true }),
      ...(formulas.length && { formulas }),
    };
  });
}

/** Las hojas de un archivo guardado, p. ej. el anexo que generó el plan. */
export const hojasDelArchivo = (storagePath: string) => hojasDe({ storagePath });

/**
 * Lee los libros del expediente, cada uno una sola vez por
 * trabajo, aunque Hugo lo pida varias veces mientras prueba columnas.
 */
export function lectorDeLibros(
  documentos: readonly DocumentoExpediente[],
  { descargar = descargarDocumento, alAbrir }: { descargar?: (ruta: string) => Promise<Uint8Array>; alAbrir?: (documento: string, hojas: readonly Hoja[]) => void } = {},
) {
  const leidos = new Map<string, Promise<Hoja[]>>();
  return async (nombre: string): Promise<{ documento: DocumentoExpediente; hojas: Hoja[] } | { error: string }> => {
    const documento = documentoPorNombre(documentos, nombre);
    if (!documento) return { error: `El expediente no tiene un documento llamado ${nombre}. Usa el nombre exacto del inventario.` };
    if (!HOJA_DE_CALCULO.test(documento.nombre)) return { error: `${documento.nombre} no es un libro de Excel o CSV.` };
    if (!leidos.has(documento.id)) leidos.set(documento.id, descargar(documento.storagePath).then(hojasDeLibro));
    const hojas = await leidos.get(documento.id)!;
    alAbrir?.(documento.nombre, hojas);
    return { documento, hojas };
  };
}

/** Ve las hojas de un libro con sus encabezados exactos. */
export const verHojasExcel = (leer: ReturnType<typeof lectorDeLibros>) =>
  tool({
    description:
      "Muestra las hojas de un libro de Excel del expediente, con los encabezados exactos de cada una, la fila de Excel donde están, lo que dice encima de la tabla (de qué proyecto es, la versión, si va con IVA) y cuántas filas de datos tiene. Para leerla con pandas en ejecutarCodigo, header es filaEncabezado menos 1. Úsala antes de definirAnexo, de armarTabla con un libro como origen o de proponerAlcanceDesdeLibro, para nombrar las columnas tal como están en el archivo.",
    inputSchema: z.object({ documento: z.string().describe("Nombre del libro como sale en el inventario.") }),
    execute: async ({ documento }) => {
      const libro = await leer(documento);
      return "error" in libro ? libro : { documento: libro.documento.nombre, hojas: encabezadosDelLibro(libro.hojas) };
    },
  });
