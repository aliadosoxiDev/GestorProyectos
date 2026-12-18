import "server-only";
import { tool } from "ai";
import * as XLSX from "xlsx";
import { z } from "zod";
import type { DocumentoExpediente } from "@/db/expediente";
import type { FuenteAnexo } from "@/db/schema";
import { descargarDocumento } from "@/lib/storage";
import { armarAnexo, claveEncabezado, contarAnexo, encabezadosDelLibro, type Hoja, type TablaAnexo } from "../domain/anexo";

const HOJA_DE_CALCULO = /\.(xlsx|xlsm|xls|csv)$/i;

/** El documento del expediente por su nombre exacto o, si no, por una parte única del nombre. */
export function documentoPorNombre<D extends Pick<DocumentoExpediente, "nombre">>(documentos: readonly D[], nombre: string): D | null {
  const exacto = documentos.find((d) => d.nombre === nombre);
  if (exacto) return exacto;
  const buscado = claveEncabezado(nombre.replace(HOJA_DE_CALCULO, ""));
  const parecidos = documentos.filter((d) => claveEncabezado(d.nombre).includes(buscado));
  return parecidos.length === 1 ? parecidos[0] : null;
}

/** Las hojas del libro con sus valores crudos: los códigos largos llegan como número, no como texto ya formateado. */
async function hojasDe(documento: Pick<DocumentoExpediente, "storagePath">): Promise<Hoja[]> {
  const libro = XLSX.read(await descargarDocumento(documento.storagePath), { type: "array", cellDates: true });
  return libro.SheetNames.map((nombre) => ({
    nombre,
    filas: XLSX.utils.sheet_to_json<Hoja["filas"][number]>(libro.Sheets[nombre], { header: 1, raw: true, defval: null, blankrows: true }),
  }));
}

/** El libro de Excel del anexo: título, encabezado con filtro y las filas, con anchos según el contenido. */
export function libroAnexo(tabla: TablaAnexo): Uint8Array {
  const aoa = [[tabla.titulo], [], tabla.columnas, ...tabla.filas];
  const hoja = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
  hoja["!cols"] = tabla.columnas.map((c, i) => {
    const largo = Math.max(c.length, ...tabla.filas.slice(0, 400).map((f) => String(f[i] ?? "").length));
    return { wch: Math.min(Math.max(largo + 2, 6), 50) };
  });
  hoja["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 2, c: 0 }, e: { r: 2 + tabla.filas.length, c: tabla.columnas.length - 1 } }) };
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Anexo");
  return XLSX.write(libro, { type: "array", bookType: "xlsx" }) as Uint8Array;
}

/**
 * Lee los libros del expediente para el anexo, cada uno una sola vez por
 * certificado, aunque Hugo lo pida varias veces mientras prueba columnas.
 */
export function lectorDeLibros(documentos: readonly DocumentoExpediente[]) {
  const leidos = new Map<string, Promise<Hoja[]>>();
  return async (nombre: string): Promise<{ documento: DocumentoExpediente; hojas: Hoja[] } | { error: string }> => {
    const documento = documentoPorNombre(documentos, nombre);
    if (!documento) return { error: `El expediente no tiene un documento llamado ${nombre}. Usa el nombre exacto del inventario.` };
    if (!HOJA_DE_CALCULO.test(documento.nombre)) return { error: `${documento.nombre} no es un libro de Excel o CSV.` };
    if (!leidos.has(documento.id)) leidos.set(documento.id, hojasDe(documento));
    return { documento, hojas: await leidos.get(documento.id)! };
  };
}

type Lector = ReturnType<typeof lectorDeLibros>;

/** Arma la tabla del anexo con los libros del expediente, o dice qué no cuadró. */
async function tablaDelAnexo(fuente: FuenteAnexo, leer: Lector): Promise<TablaAnexo | { error: string }> {
  const principal = await leer(fuente.documento);
  if ("error" in principal) return principal;
  const comp = fuente.complemento ? await leer(fuente.complemento.documento) : null;
  const tabla = armarAnexo({ ...fuente, documento: principal.documento.nombre }, principal.hojas, comp && !("error" in comp) ? comp.hojas : null);
  if ("error" in tabla) return tabla;
  if (tabla.filas.length === 0) return { error: `La tabla de ${principal.documento.nombre} no tiene filas.` };
  return tabla;
}

/** El anexo en Excel con la fuente que Hugo ya probó. */
export async function anexoDelExpediente(
  fuente: FuenteAnexo,
  leer: Lector,
): Promise<{ bytes: Uint8Array; filas: number; avisos: string[] } | { error: string }> {
  const tabla = await tablaDelAnexo(fuente, leer);
  if ("error" in tabla) return { error: `No se armó el anexo. ${tabla.error}` };
  return { bytes: libroAnexo(tabla), filas: tabla.filas.length, avisos: tabla.avisos };
}

const columna = z.object({
  titulo: z.string().describe("Título de la columna en el anexo, en español claro."),
  origen: z.string().describe("Encabezado EXACTO de la columna en la hoja, como lo devuelve verHojasExcel."),
});

/**
 * Las herramientas con que Hugo arma el anexo mientras lee: ver las hojas y
 * encabezados reales de un libro y probar la definición del anexo. La última
 * definición que funcionó es la que se usa: Hugo no puede entregar un anexo
 * que el código no pudo armar.
 */
export function herramientasAnexo(leer: Lector) {
  let definido: FuenteAnexo | null = null;
  let tablaDefinida: TablaAnexo | null = null;
  const herramientas = {
    verHojasExcel: tool({
      description:
        "Muestra las hojas de un libro de Excel del expediente, con los encabezados exactos de cada una y cuántas filas tiene. Úsala antes de definirAnexo para nombrar las columnas tal como están en el archivo original.",
      inputSchema: z.object({ documento: z.string().describe("Nombre del libro como sale en el inventario.") }),
      execute: async ({ documento }) => {
        const libro = await leer(documento);
        return "error" in libro ? libro : { documento: libro.documento.nombre, hojas: encabezadosDelLibro(libro.hojas) };
      },
    }),
    definirAnexo: tool({
      description:
        "Define y prueba el anexo en Excel del certificado: de qué libro y hoja se copian todas las filas, con qué columnas, y opcionalmente otro libro que completa cada fila unido por columnas clave. " +
        "Si algo no cuadra devuelve el error con los encabezados reales: corrige y vuelve a llamarla. Si funciona devuelve cuántas filas tiene y las primeras como muestra. Se usa la última definición que funcionó.",
      inputSchema: z.object({
        titulo: z.string().describe("Título del anexo, p. ej. Anexo A. Relación de sedes beneficiarias y estado de afectación."),
        documento: z.string().describe("Nombre exacto del libro principal del expediente."),
        hoja: z.string().nullable().describe("Nombre exacto de la hoja, o null para buscarla."),
        columnas: z.array(columna).min(1),
        complemento: z
          .object({
            documento: z.string(),
            hoja: z.string().nullable(),
            clave: z.array(z.string()).min(1).describe("Encabezados exactos de la hoja principal que identifican cada fila."),
            claveComplemento: z.array(z.string()).min(1).describe("Los encabezados equivalentes en la hoja del complemento, en el mismo orden."),
            columnas: z.array(columna).min(1),
          })
          .nullable(),
        columnaParaLaEntidad: z.string().nullable().describe("Título de una columna vacía al final para que la entidad valide cada fila."),
      }),
      execute: async (fuente) => {
        const tabla = await tablaDelAnexo(fuente, leer);
        if ("error" in tabla) {
          const libro = await leer(fuente.documento);
          return { error: tabla.error, ...("error" in libro ? {} : { hojas: encabezadosDelLibro(libro.hojas) }) };
        }
        definido = fuente;
        tablaDefinida = tabla;
        return { ok: true, filas: tabla.filas.length, columnas: tabla.columnas, muestra: tabla.filas.slice(0, 3), avisos: tabla.avisos };
      },
    }),
    contarEnAnexo: tool({
      description:
        "Cuenta en código las filas del anexo ya definido, agrupadas por una columna (p. ej. Municipio) y desglosadas por otra con categorías (p. ej. el estado del soporte o la habitabilidad). " +
        "Usa estas cifras en las tablas y textos del certificado: así cuadran con el anexo. Las columnas se nombran con el título que tienen en el anexo.",
      inputSchema: z.object({
        agruparPor: z.string().nullable().describe("Título de la columna del anexo por la que se agrupa, o null para el total."),
        desglosarPor: z.string().nullable().describe("Título de la columna cuyos valores se cuentan por grupo, o null para contar solo filas."),
      }),
      execute: async ({ agruparPor, desglosarPor }) =>
        tablaDefinida ? contarAnexo(tablaDefinida, agruparPor, desglosarPor) : { error: "Primero define el anexo con definirAnexo." },
    }),
  };
  return { herramientas, definido: () => definido };
}
