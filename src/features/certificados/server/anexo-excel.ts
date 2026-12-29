import "server-only";
import { tool } from "ai";
import * as XLSX from "xlsx";
import { z } from "zod";
import type { DocumentoExpediente } from "@/db/expediente";
import type { FuenteAnexo, FuenteCruce, TablaDeDatos } from "@/db/schema";
import { columnasSedes, consolidar, sedesEtnicas, type Evidencia } from "../domain/consolidar";
import { descargarDocumento } from "@/lib/storage";
import { armarAnexo, claveEncabezado, encabezadosDelLibro, fuenteDeLibro, type Hoja, type TablaAnexo } from "../domain/anexo";
import { cruzarLibro, hojaCruce, type CruceHecho } from "../domain/cruce-activos";
import { armarTablaDeDatos, type Fuente, type TablaArmada } from "../domain/tablas";
import { municipioDeLaFicha } from "../domain/forma";

const HOJA_DE_CALCULO = /\.(xlsx|xlsm|xls|csv)$/i;

/** El documento del expediente por su nombre exacto o, si no, por una parte única del nombre. */
export function documentoPorNombre<D extends Pick<DocumentoExpediente, "nombre">>(documentos: readonly D[], nombre: string): D | null {
  const exacto = documentos.filter((d) => d.nombre === nombre);
  if (exacto.length) return exacto.length === 1 ? exacto[0] : null;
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

/** Las hojas de un archivo guardado, p. ej. el anexo que generó el plan. */
export const hojasDelArchivo = (storagePath: string) => hojasDe({ storagePath });

/** El libro de Excel del anexo: título, encabezado con filtro y las filas, con anchos según el contenido. */
export function libroAnexo(tabla: TablaAnexo, datos = consolidar(tabla, []), cruces: readonly CruceHecho[] = []): Uint8Array {
  const aoa = [[tabla.titulo], [], tabla.columnas, ...tabla.filas];
  const hoja = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
  hoja["!cols"] = tabla.columnas.map((c, i) => {
    const largo = Math.max(c.length, ...tabla.filas.slice(0, 400).map((f) => String(f[i] ?? "").length));
    return { wch: Math.min(Math.max(largo + 2, 6), 50) };
  });
  hoja["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 2, c: 0 }, e: { r: 2 + tabla.filas.length, c: tabla.columnas.length - 1 } }) };
  const libro = XLSX.utils.book_new();
  const { municipio, dane, estado } = columnasSedes(tabla);
  XLSX.utils.book_append_sheet(libro, hoja, dane >= 0 ? "Sedes" : "Anexo");
  if (municipio >= 0) {
    const { titulos, resumen, totales } = datos;
    const filas = [["Resumen por municipio"], [], titulos, ...resumen, ["Total", ...totales]];
    if (estado >= 0 && totales[0]) filas.push(["Porcentaje", "", ...totales.slice(1, 5).map(n => n / totales[0])]);
    const resumenHoja = XLSX.utils.aoa_to_sheet(filas);
    if (estado >= 0 && totales[0]) {
      for (const c of ["C","D","E","F"]) resumenHoja[c + filas.length].z = "0.0%";
    }
    resumenHoja["!cols"] = titulos.map(t => ({ wch: Math.max(22, t.length + 3) }));
    XLSX.utils.book_append_sheet(libro, resumenHoja, "Resumen");
  }
  if (datos.referencias.length) {
    const referencias = XLSX.utils.aoa_to_sheet([
      ["Coincidencias de código DANE en PDF. Verificar el soporte antes de certificar."],
      ["Código DANE sede", "Municipio", "Archivo", "Versión"], ...datos.referencias,
    ]);
    referencias["!cols"] = [22, 28, 75, 12].map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(libro, referencias, "Referencias");
  }
  if (datos.enlaces.length) {
    const hoja = XLSX.utils.aoa_to_sheet([
      ["Coincidencias por nombre de archivo. Verificar la sede y el contenido antes de firmar."],
      ["Código DANE sede", "Municipio", "Referencia", "Archivo", "Versión"], ...datos.enlaces,
    ]);
    hoja["!cols"] = [22, 28, 16, 75, 12].map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(libro, hoja, "Soportes");
  }
  if (cruces.length) {
    const hoja = XLSX.utils.aoa_to_sheet(hojaCruce(tabla, cruces), { cellDates: true });
    hoja["!cols"] = [22, 28, 50, ...cruces.map(() => 30)].map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(libro, hoja, "Cruce");
  }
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

/** Los municipios del anexo con el nombre de la ficha del proyecto: el libro fuente suele traerlos en mayúsculas y sin tildes. */
function conMunicipiosDeLaFicha(tabla: TablaAnexo, municipios: readonly string[]): TablaAnexo {
  const col = tabla.columnas.findIndex((c) => /^municipio\b/.test(claveEncabezado(c)));
  if (col < 0 || !municipios.length) return tabla;
  const nombre = municipioDeLaFicha(municipios);
  return { ...tabla, filas: tabla.filas.map((f) => f.map((v, i) => (i === col && typeof v === "string" ? nombre(v) : v))) };
}

/** Arma la tabla del anexo con los libros del expediente, o dice qué no cuadró. */
export async function tablaDelAnexo(fuente: FuenteAnexo, leer: Lector, municipios: readonly string[] = []): Promise<TablaAnexo | { error: string }> {
  const principal = await leer(fuente.documento);
  if ("error" in principal) return principal;
  const comp = fuente.complemento ? await leer(fuente.complemento.documento) : null;
  const tabla = armarAnexo({ ...fuente, documento: principal.documento.nombre }, principal.hojas, comp && !("error" in comp) ? comp.hojas : null);
  if ("error" in tabla) return tabla;
  if (tabla.filas.length === 0) return { error: `La tabla de ${principal.documento.nombre} no tiene filas.` };
  return conMunicipiosDeLaFicha(tabla, municipios);
}

/** Une con el anexo los libros que Hugo ya probó. El que no cuadre queda por fuera con su aviso. */
export async function cruzarFuentes(tabla: TablaAnexo, fuentes: readonly FuenteCruce[], leer: Lector) {
  const hechos: CruceHecho[] = [];
  const avisos: string[] = [];
  for (const fuente of fuentes) {
    const libro = await leer(fuente.documento);
    const hecho = "error" in libro ? libro : cruzarLibro(tabla, fuente, libro.hojas);
    if ("error" in hecho) avisos.push(`No se cruzó ${fuente.titulo}. ${hecho.error}`);
    else hechos.push(hecho);
  }
  return { hechos, avisos };
}

const MAX_CRUCES = 10;

/**
 * Las herramientas con que Hugo une otros libros con los activos del anexo. Hugo
 * dice qué columnas y el código cruza y cuenta: solo queda lo que funcionó.
 */
export function herramientasCruce(leer: Lector, tabla: TablaAnexo) {
  const fuentes = new Map<string, FuenteCruce>();
  const herramientas = {
    verHojasExcel: verHojasExcel(leer),
    cruzarConAnexo: tool({
      description:
        "Une un dato de un libro del expediente con las filas del anexo y lo cuenta por municipio. Por un código en común o, si no hay, por municipio y nombre. Una llamada por dato. Si la clave no identifica cada fila devuelve el error: corrige las columnas y vuelve a llamarla. Lo que funciona queda en la propuesta. Repetir un título reemplaza el anterior.",
      inputSchema: z.object({
        titulo: z.string().trim().min(3).max(60).describe("Nombre corto del dato en español claro, p. ej. Otra intervención, Portátiles asignados."),
        clase: z.enum(["financiacion", "existente", "entrega", "otro"]).describe("financiacion: la columna nombra otra fuente, contrato u obra (gobernación, regalías, pólizas, cooperación, donaciones de una empresa). existente: bienes o servicios que ya tiene. entrega: lo que recibe de este proyecto, nunca lo que dona o entrega otro. otro: lo demás."),
        documento: z.string().describe("Nombre exacto del libro."),
        hoja: z.string().nullable().describe("Nombre exacto de la hoja, o null para buscarla."),
        claveAnexo: z.array(z.string()).min(1).max(3).describe("Títulos EXACTOS de las columnas del anexo que identifican la fila: el código propio, o el municipio y el nombre."),
        clave: z.array(z.string()).min(1).max(3).describe("Los encabezados EXACTOS equivalentes en el libro, en el mismo orden."),
        columna: z.string().describe("Encabezado EXACTO de la columna con el dato."),
      }),
      execute: async (pedida) => {
        const libro = await leer(pedida.documento);
        if ("error" in libro) return libro;
        const fuente = { ...pedida, documento: libro.documento.nombre };
        const hecho = cruzarLibro(tabla, fuente, libro.hojas);
        if ("error" in hecho) return { ...hecho, hojas: encabezadosDelLibro(libro.hojas) };
        if (!fuentes.has(fuente.titulo) && fuentes.size >= MAX_CRUCES) return { error: `Ya hay ${MAX_CRUCES} cruces. Deja los que sirven para los documentos.` };
        fuentes.set(fuente.titulo, fuente);
        return { ok: true, ...hecho.cruce };
      },
    }),
  };
  return { herramientas, fuentes: () => [...fuentes.values()] };
}

/** El anexo en Excel con la fuente que Hugo ya probó. */
export async function anexoDelExpediente(
  fuente: FuenteAnexo,
  leer: Lector,
  leerPdf: () => Promise<Evidencia[]>,
  municipios: readonly string[] = [],
  fuentesCruce: readonly FuenteCruce[] = [],
) {
  const tabla = await tablaDelAnexo(fuente, leer, municipios);
  if ("error" in tabla) return { error: `No se armó el anexo. ${tabla.error}` };
  const { dane, municipio } = columnasSedes(tabla);
  const pdf = dane >= 0 ? await leerPdf() : [];
  const datos = consolidar(tabla, pdf);
  const avisos = [...tabla.avisos, ...datos.avisos];
  const sinTexto = pdf.filter(d => !d.legible).length;
  if (sinTexto) avisos.push(`${sinTexto} PDF sin texto para cruzar. Revisa esos soportes manualmente.`);
  if (pdf.length) avisos.push(`${datos.mencionesPdf} de ${pdf.length} PDF mencionan códigos de sede del anexo. Verifica si acreditan la afectación.`);
  const { hechos, avisos: deCruces } = await cruzarFuentes(tabla, fuentesCruce, leer);
  avisos.push(...deCruces);
  return { columnas: tabla.columnas, cruces: hechos.map(h => h.cruce), bytes: libroAnexo(tabla, datos, hechos), filas: tabla.filas.length, etnicas: sedesEtnicas(tabla), avisos, fuentes: datos.fuentes,
    municipios: municipio >= 0 ? datos.municipios : null, errores: [...tabla.avisos, ...datos.errores] };
}

const columna = z.object({
  titulo: z.string().describe("Título de la columna en el anexo, en español claro."),
  origen: z.string().describe("Encabezado EXACTO de la columna en la hoja, como lo devuelve verHojasExcel."),
});

/** Ve las hojas de un libro con sus encabezados exactos. */
const verHojasExcel = (leer: Lector) =>
  tool({
    description:
      "Muestra las hojas de un libro de Excel del expediente, con los encabezados exactos de cada una y cuántas filas tiene. Úsala antes de definirAnexo o de armarTabla con un libro como origen, para nombrar las columnas tal como están en el archivo.",
    inputSchema: z.object({ documento: z.string().describe("Nombre del libro como sale en el inventario.") }),
    execute: async ({ documento }) => {
      const libro = await leer(documento);
      return "error" in libro ? libro : { documento: libro.documento.nombre, hojas: encabezadosDelLibro(libro.hojas) };
    },
  });

/** Las columnas de la fuente que nombra una tabla: las que hay que encontrar en el libro. */
const columnasNombradas = (spec: TablaDeDatos) => [
  ...new Set([
    ...spec.filtro.map((f) => f.columna),
    ...spec.agruparPor,
    ...spec.ordenarPor,
    ...spec.columnas.flatMap((c) => (c.columna ? [c.columna] : [])),
  ]),
];

/**
 * Arma las tablas de un documento con las filas del anexo del proyecto o de
 * un libro del expediente. Cada libro se lee una vez.
 */
export function armadorDeTablas(leer: Lector, anexo: FuenteAnexo | null, municipios: readonly string[] = []) {
  let delAnexo: Promise<TablaAnexo | { error: string }> | null = null;
  const fuente = async (spec: TablaDeDatos): Promise<Fuente | { error: string }> => {
    if (!spec.origen) {
      if (!anexo) return { error: "El proyecto no tiene anexo definido: usa un libro del expediente como origen." };
      delAnexo ??= tablaDelAnexo(anexo, leer, municipios);
      return delAnexo;
    }
    const libro = await leer(spec.origen.documento);
    if ("error" in libro) return libro;
    return fuenteDeLibro(libro.hojas, spec.origen.hoja, columnasNombradas(spec));
  };
  return async (spec: TablaDeDatos, ambito: string): Promise<TablaArmada | { error: string; columnas?: string[] }> => {
    const f = await fuente(spec);
    if ("error" in f) return f;
    const tabla = armarTablaDeDatos(f, spec, ambito);
    return "error" in tabla ? { ...tabla, columnas: [...f.columnas] } : tabla;
  };
}

const columnaTabla = z.object({
  titulo: z.string().describe("Título de la columna en el certificado."),
  tipo: z
    .enum(["valor", "numero", "contar", "contarSi", "sumar", "distintos", "vacia"])
    .describe(
      "valor: el de la columna de la fuente (agrupando, el de la primera fila del grupo). numero: consecutivo. contar: filas. contarSi: filas cuya columna está en valores. sumar: suma de la columna. distintos: valores distintos de la columna. vacia: celda para que la entidad la llene.",
    ),
  columna: z.string().nullable().describe("Encabezado exacto de la columna de la fuente. Null en numero, contar y vacia."),
  valores: z.array(z.string()).nullable().describe('Solo en contarSi: los valores que se cuentan, p. ej. ["Urbana"] o ["(vacío)"].'),
});

const MAX_FILAS_MUESTRA = 40;

/**
 * Las herramientas con que Hugo arma las tablas del documento mientras lee:
 * ver las hojas de un libro y armar una tabla que el código calcula sobre
 * las filas reales. Las tablas quedan con un ID que Hugo cita en el numeral,
 * y el código las vuelve a armar al escribir cada documento con su ámbito.
 */
export function herramientasTablas(leer: Lector, anexo: FuenteAnexo | null, municipios: readonly string[] = []) {
  const armar = armadorDeTablas(leer, anexo, municipios);
  const tablas: Record<string, TablaDeDatos> = {};
  const herramientas = {
    verHojasExcel: verHojasExcel(leer),
    armarTabla: tool({
      description:
        "Arma en código una tabla del documento sobre las filas del anexo del proyecto (origen null) o de un libro del expediente: filtra, agrupa, cuenta, suma y agrega el total. Devuelve un ID (p. ej. T1) para poner en tablaDeDatos del numeral y las filas que resultan, que son las cifras que debes usar en el texto. " +
        'En los filtros, el valor "{ambito}" se cambia por el municipio de cada documento: así una sola tabla sirve para todos los municipios. Para probarla, pasa ambitoDePrueba. Si algo no cuadra devuelve el error con las columnas reales.',
      inputSchema: z.object({
        origen: z
          .object({ documento: z.string().describe("Nombre exacto del libro."), hoja: z.string().nullable() })
          .nullable()
          .describe("Null para el anexo del proyecto. Un libro del expediente si el dato no está en el anexo."),
        filtro: z.array(z.object({ columna: z.string(), valores: z.array(z.string()) })).describe("Filas que entran: la columna debe tener uno de los valores."),
        agruparPor: z.array(z.string()).describe("Columnas de la fuente por las que se agrupa. Vacío: una fila por cada fila de la fuente."),
        ordenarPor: z.array(z.string()).describe("Columnas de la fuente por las que se ordenan las filas."),
        columnas: z.array(columnaTabla).min(1),
        total: z.boolean().describe("Si lleva fila de total al final."),
        ambitoDePrueba: z.string().nullable().describe("El municipio o grupo con que se prueba un filtro con {ambito}."),
      }),
      execute: async ({ ambitoDePrueba, ...spec }) => {
        const tabla = await armar(spec, ambitoDePrueba ?? "");
        if ("error" in tabla) return tabla;
        const id = `T${Object.keys(tablas).length + 1}`;
        tablas[id] = spec;
        const filas = tabla.filas.length > MAX_FILAS_MUESTRA ? [...tabla.filas.slice(0, MAX_FILAS_MUESTRA - 1), tabla.filas.at(-1)!] : tabla.filas;
        return {
          id,
          columnas: tabla.columnas,
          filas,
          ...(filas.length < tabla.filas.length ? { aviso: `Se muestran ${filas.length - 1} de ${tabla.filas.length} filas y la última. El documento lleva todas.` } : {}),
          filasDeLaFuente: tabla.filasDeDatos,
        };
      },
    }),
  };
  return { herramientas, tablas: () => tablas };
}

/**
 * Las herramientas con que Hugo define el anexo del proyecto en el plan: ver
 * las hojas y encabezados reales de un libro, probar la definición y contar
 * sobre el anexo ya definido. La última definición que funcionó es la que se
 * usa: Hugo no puede entregar un anexo que el código no pudo armar.
 */
export function herramientasAnexo(leer: Lector) {
  let definido: FuenteAnexo | null = null;
  let armar: ReturnType<typeof armadorDeTablas> | null = null;
  const herramientas = {
    verHojasExcel: verHojasExcel(leer),
    definirAnexo: tool({
      description:
        "Define y prueba el anexo en Excel del proyecto: de qué libro y hoja se copian las filas, con qué columnas, cuáles filas entran si no son todas, y opcionalmente otro libro que completa cada fila unido por columnas clave. " +
        "Si algo no cuadra devuelve el error con los encabezados reales: corrige y vuelve a llamarla. Si funciona devuelve cuántas filas tiene y las primeras como muestra. Se usa la última definición que funcionó.",
      inputSchema: z.object({
        titulo: z.string().describe("Título del anexo, p. ej. Anexo A. Relación de sedes beneficiarias y estado de afectación."),
        documento: z.string().describe("Nombre exacto del libro principal del expediente."),
        hoja: z.string().nullable().describe("Nombre exacto de la hoja, o null para buscarla."),
        columnas: z.array(columna).min(1),
        filtro: z
          .array(z.object({ columna: z.string().describe("Una columna del anexo, por su título."), valores: z.array(z.string()).min(1).describe('Los valores que entran, escritos como en el libro, p. ej. ["Habitable (Verde)"].') }))
          .optional()
          .describe("Vacío: entran todas las filas. Solo si el equipo decidió que el proyecto cubre una parte de los activos del libro. La fila entra si cumple todos."),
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
        const validacion = consolidar(tabla, []);
        if (validacion.errores.length || tabla.avisos.length) {
          return { error: [...validacion.errores, ...tabla.avisos].join(" "), sugerencia: "Verifica los códigos de sede, las claves y la cobertura del complemento." };
        }
        const principal = await leer(fuente.documento);
        if ("error" in principal) return principal;
        fuente.documento = principal.documento.nombre;
        if (fuente.complemento) {
          const comp = await leer(fuente.complemento.documento);
          if ("error" in comp) return comp;
          fuente.complemento.documento = comp.documento.nombre;
        }
        // El filtro se guarda por el encabezado de la hoja: el título puede cambiar en la línea siguiente.
        fuente.filtro = fuente.filtro?.map((f) => ({ ...f, columna: fuente.columnas.find((c) => claveEncabezado(c.titulo) === claveEncabezado(f.columna))?.origen ?? f.columna }));
        // Los títulos como quedaron en la tabla: los demás pasos buscan las columnas por ese nombre.
        fuente.columnas = fuente.columnas.map((c, i) => ({ ...c, titulo: tabla.columnas[i + 1] }));
        definido = fuente;
        armar = armadorDeTablas(leer, fuente);
        return { ok: true, filas: tabla.filas.length, columnas: tabla.columnas, muestra: tabla.filas.slice(0, 3), avisos: tabla.avisos };
      },
    }),
    contarEnAnexo: tool({
      description:
        "Cuenta en código las filas del anexo ya definido, agrupadas por una columna (p. ej. Municipio) y, si se pide, por cada valor de otra (p. ej. la población étnica). Úsala para decidir qué documentos proponer con cifras.",
      inputSchema: z.object({
        agruparPor: z.string().nullable().describe("Título de la columna del anexo por la que se agrupa, o null para el total."),
        sumar: z.array(z.string()).describe("Títulos de columnas numéricas del anexo que se suman por grupo (p. ej. Matrícula)."),
      }),
      execute: async ({ agruparPor, sumar }) => {
        if (!armar) return { error: "Primero define el anexo con definirAnexo." };
        const tabla = await armar(
          {
            origen: null,
            filtro: [],
            agruparPor: agruparPor ? [agruparPor] : [],
            ordenarPor: [],
            columnas: [
              agruparPor ? { titulo: agruparPor, tipo: "valor", columna: agruparPor, valores: null } : { titulo: "", tipo: "numero", columna: null, valores: null },
              { titulo: "Filas", tipo: "contar", columna: null, valores: null },
              ...sumar.map((c) => ({ titulo: c, tipo: "sumar" as const, columna: c, valores: null })),
            ],
            total: true,
          },
          "",
        );
        if ("error" in tabla) return tabla;
        // Sin agrupar solo interesa el total, no cada fila.
        return { columnas: tabla.columnas, filas: agruparPor ? tabla.filas : tabla.filas.slice(-1) };
      },
    }),
  };
  return { herramientas, definido: () => definido };
}
