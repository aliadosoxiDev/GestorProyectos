import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { restituirTildes } from "@/lib/ai/restituir-tildes";
import { archivosNombrados } from "../domain/repaso-documento";
import { pasajesInternos, pasajesSinResolver, referenciasInternas } from "../domain/uso-externo";
import { FormulaInvalidaError, numeroDe, plano } from "../domain/hoja-calculo";
import type { ArchivoHugo } from "../documentos";
import { xlsxHugo } from "./xlsx-hugo";

export const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Filas de un libro escrito por Hugo: cada una la escribe el modelo, y más no caben en su respuesta. */
const MAX_FILAS = 200;

const columnaEntrada = z.object({
  titulo: z.string().trim().min(1).max(120).describe("Encabezado en español claro, sin repetir en la hoja."),
  tipo: z.enum(["texto", "numero", "pesos", "porcentaje"]).describe("Los códigos (DANE, BPIN, UNSPSC) son texto."),
  formula: z
    .string()
    .max(500)
    .optional()
    .describe(
      "Fórmula de la columna con los títulos de otras columnas de la hoja entre llaves: {Cantidad} * {Valor unitario}, {Subtotal} * 19%, PROMEDIO({Proveedor 1}, {Proveedor 2}, {Proveedor 3}). También SUMA, MIN y MAX. En esa columna deja las celdas vacías: el código las calcula.",
    ),
  llenar: z.boolean().optional().describe("true si la llena quien recibe el archivo: sale en amarillo."),
  sumar: z.boolean().optional().describe("true para sumarla en la fila de total. No escribas tú la fila de total."),
});

export const libroEntrada = z.object({
  para: z.enum(["externo", "interno"]).describe("externo si lo recibe alguien fuera del equipo (proveedor, entidad, ministerio). interno si es trabajo del equipo, como el estudio de mercado."),
  titulo: z.string().trim().min(1).max(200).describe("Título del libro, con el nombre del proyecto si cabe. También nombra el archivo."),
  subtitulo: z.string().trim().max(300).optional().describe("Línea bajo el título: proyecto, BPIN o ID, entidad y fecha."),
  hojas: z
    .array(
      z.object({
        nombre: z.string().trim().min(1).max(31).describe("Nombre de la pestaña."),
        titulo: z.string().trim().max(200).optional().describe("Título de la hoja. El del libro si no se indica."),
        instrucciones: z.array(z.string().trim().min(1).max(600)).max(12).optional().describe("Pasos para llenar la hoja, sin numerarlos."),
        columnas: z.array(columnaEntrada).min(1).max(20),
        filas: z
          .array(z.array(z.string()))
          .max(MAX_FILAS)
          .describe("Una lista por fila, con una celda por columna en el mismo orden. Sin filas de promedio, mínimo ni total. Vacía (\"\") la que se llena o se calcula. Números sin separador de miles y con punto decimal."),
      }),
    )
    .min(1)
    .max(8),
  fuentes: z.array(z.string().trim().min(1)).max(40).optional().describe("De dónde sale cada dato y qué quedó por fuera. Va en una hoja aparte, solo en uno interno."),
});

export type LibroGuardado = z.infer<typeof libroEntrada>;

const textosDelLibro = (libro: LibroGuardado) => [libro.titulo, libro.subtitulo ?? "", ...libro.hojas.flatMap((h) => [h.titulo ?? "", ...(h.instrucciones ?? []), ...h.columnas.map((c) => c.titulo), ...h.filas.flat()])];

/** El aviso de los archivos que nombra algo que se envía afuera. No lo frena: puede ser un anexo que va con él. */
export function avisoArchivos(textos: readonly string[], como: string): string | null {
  const nombres = archivosNombrados(textos);
  if (!nombres.length) return null;
  return `Lo recibe alguien de afuera y nombra archivos que no conoce: ${nombres.slice(0, 5).map((n) => `«${n}»`).join(", ")}. ${como}: di el documento por su título y su fecha. Si es un anexo que se envía con él, déjalo.`;
}

const citar = (pasajes: readonly string[]) => pasajes.slice(0, 5).map((p) => `«${p}»`).join(", ");

/**
 * Lo que se le avisa a Hugo de algo que recibe alguien de afuera, o null.
 * Ninguno frena la entrega: a veces ese texto está bien ahí. `archivos` son los
 * nombres del expediente, para reconocer sus códigos.
 */
export function avisosExternos(textos: readonly string[], como: string, archivos: readonly string[] = []): string | null {
  const internas = referenciasInternas(textos, archivos);
  const abiertos = pasajesSinResolver(textos);
  return (
    [
      avisoArchivos(textos, como),
      internas.length > 0 && `Se refiere a archivos de trabajo del equipo que quien lo recibe no conoce: ${citar(internas)}. ${como}: da el dato sin decir de qué archivo interno salió ni a cuál reemplaza, o nombra el anexo que sí va con el documento.`,
      abiertos.length > 0 && `Deja datos sin cerrar: ${citar(abiertos)}. Si el dato está en el expediente o te lo dieron, ponlo. Si no, quita la mención y pídeselo al equipo en tu respuesta. Déjalo solo si lo debe llenar quien lo recibe o lo firma.`,
    ]
      .filter(Boolean)
      .join(" ") || null
  );
}

/** Lo que está mal armado en un libro, o no puede salir de la oficina, antes de escribirlo. */
export function problemaDelLibro(libro: LibroGuardado): string | null {
  if (libro.para === "externo") {
    const textos = textosDelLibro(libro);
    const [interno] = pasajesInternos(textos);
    if (interno) return `El Excel lo recibe alguien de afuera y ${interno.que} («${interno.pasaje}»).`;
  }
  for (const h of libro.hojas) {
    if (!h.filas.length) return `La hoja "${h.nombre}" no tiene filas. Pon los ítems, aunque las celdas que se llenan vayan vacías.`;
    const mala = h.filas.findIndex((f) => f.length !== h.columnas.length);
    if (mala >= 0) return `En la hoja "${h.nombre}" la fila ${mala + 1} tiene ${h.filas[mala].length} celdas y hay ${h.columnas.length} columnas.`;

    // Un promedio escrito a mano no cambia cuando llega otra cotización, y se ve igual que uno calculado.
    const resumen = h.filas.find((f) => /^(promedio|(sub)?total)\b/.test(plano(f[h.columnas.findIndex((c) => c.tipo === "texto")] ?? "")) && f.some((v, i) => h.columnas[i].tipo !== "texto" && !h.columnas[i].formula && numeroDe(v, h.columnas[i].tipo) !== null));
    if (resumen) {
      return (
        `En la hoja "${h.nombre}" hay una fila de promedio o de total con cifras escritas a mano, que no cambian si cambia un dato. Un total va con "sumar" en la columna. ` +
        "Para promediar cotizaciones pon una fila por ítem y una columna por proveedor, con otra columna PROMEDIO({Proveedor 1}, {Proveedor 2}). Un resumen de cifras va en tu respuesta."
      );
    }

    // Un DANE repetido en sedes distintas es el de la institución.
    const titulos = h.columnas.map((c) => plano(c.titulo));
    const sede = titulos.findIndex((t) => /^(nombre (de la )?)?sede( educativa)?$/.test(t));
    const dane = titulos.findIndex((t) => /\bdane\b/.test(t) && !/instituci|\bie\b|establecimiento/.test(t));
    if (sede < 0 || dane < 0) continue;
    const sedes = new Map<string, string>();
    for (const f of h.filas) {
      const [codigo, nombre] = [f[dane].trim(), plano(f[sede])];
      if (!codigo || !nombre) continue;
      if (sedes.has(codigo) && sedes.get(codigo) !== nombre) {
        return `En la hoja "${h.nombre}" el código DANE ${codigo} está en dos sedes distintas: es el de la institución. Pon el de cada sede o titula la columna Código DANE de la institución.`;
      }
      sedes.set(codigo, nombre);
    }
  }
  return null;
}

/** Repone las tildes del libro. Las fórmulas nombran los títulos de las columnas, así que cambian con ellos. */
async function conTildes(libro: LibroGuardado, abortSignal?: AbortSignal) {
  const { valor, sinCorregir } = await restituirTildes(libro, { omitir: ["para", "tipo", "formula", "fuentes"], abortSignal });
  const hojas = valor.hojas.map((h, i) => {
    const nuevos = new Map(libro.hojas[i].columnas.map((c, j) => [plano(c.titulo), h.columnas[j].titulo]));
    return { ...h, columnas: h.columnas.map((c) => (c.formula ? { ...c, formula: c.formula.replace(/\{([^}]*)\}/g, (todo, t: string) => (nuevos.has(plano(t)) ? `{${nuevos.get(plano(t))}}` : todo)) } : c)) };
  });
  return { libro: { ...valor, hojas }, sinCorregir };
}

/** `entregar` guarda el archivo con su contenido y lo deja como descarga del turno. `archivos` son los nombres del expediente. */
export function herramientaExcel(entregar: (libro: LibroGuardado, bytes: Uint8Array) => Promise<ArchivoHugo>, archivos: readonly string[] = []) {
  return tool({
    description:
      "Crea un Excel (.xlsx) terminado: título, instrucciones, encabezado fijo, formato de pesos, fórmulas, celdas amarillas para llenar, total y varias hojas. " +
      `Sirve para el cuadro que llena un proveedor, el estudio de mercado con el promedio de las cotizaciones, un presupuesto, un cronograma, una lista de chequeo o un plan de trabajo. Hasta ${MAX_FILAS} filas por hoja.`,
    inputSchema: libroEntrada,
    execute: async (entrada, { abortSignal }): Promise<{ archivos: ArchivoHugo[]; aviso?: string; error?: string }> => {
      // Las fuentes nombran archivos del expediente: no le llegan a un proveedor aunque Hugo las escriba.
      const escrito = entrada.para === "externo" ? { ...entrada, fuentes: undefined } : entrada;
      const problema = problemaDelLibro(escrito);
      if (problema) return { archivos: [], error: `${problema} Corrígelo y vuelve a llamar la herramienta.` };
      const { libro, sinCorregir } = await conTildes(escrito, abortSignal);
      let bytes: Uint8Array;
      try {
        bytes = await xlsxHugo(libro);
      } catch (error) {
        if (error instanceof FormulaInvalidaError) return { archivos: [], error: `${error.message} Corrígelo y vuelve a llamar la herramienta.` };
        throw error;
      }
      try {
        const nombrados = libro.para === "externo" ? avisosExternos(textosDelLibro(libro), "Corrígelo con generarExcel", archivos) : null;
        const aviso = [nombrados, sinCorregir && "No se pudieron revisar todas las tildes. Dile al equipo que revise la ortografía antes de enviarlo."].filter(Boolean).join(" ");
        return { archivos: [await entregar(libro, bytes)], ...(aviso && { aviso }) };
      } catch (error) {
        console.error("No se pudo guardar el Excel", error);
        return { archivos: [], error: "El Excel se armó pero no se pudo guardar. Intenta de nuevo." };
      }
    },
  });
}
