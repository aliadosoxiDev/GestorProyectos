import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { restituirTildes } from "@/lib/ai/restituir-tildes";
import { archivosNombrados } from "../domain/repaso-documento";
import { pasajesInternos, pasajesSinResolver, referenciasInternas } from "../domain/uso-externo";
import { cuentasDe, FormulaInvalidaError, formulasDe, formulasVaciasEnHoja, numeroDe, plano, soloDanElIva } from "../domain/hoja-calculo";
import { celdaExcel, datoExcel, problemaDeDatos } from "../domain/datos-excel";
import { cotejarFilasConFuentes, lineasDeCotejo, type CotejoHoja, type LibroAbierto } from "../domain/cotejar-filas";
import type { ArchivoHugo } from "../documentos";
import { xlsxHugo } from "./xlsx-hugo";

export const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Filas de un libro escrito por Hugo: cada una la escribe el modelo, y más no caben en su respuesta. */
const MAX_FILAS = 200;

const columnaEntrada = z.object({
  titulo: z.string().trim().min(1).max(120).describe("Encabezado en español claro, sin repetir en la hoja."),
  tipo: z.enum(["texto", "numero", "pesos", "porcentaje", "fecha"]).describe("Los códigos (DANE, BPIN, UNSPSC) son texto."),
  formula: z
    .string()
    .max(500)
    .optional()
    .describe(
      "Fórmula de la columna con los títulos de otras columnas de la hoja entre llaves: {Cantidad} * {Valor unitario}, {Subtotal} * 19%, PROMEDIO({Proveedor 1}, {Proveedor 2}, {Proveedor 3}). También MIN, MAX, REDONDEAR(cuenta, decimales) y REDONDEAR.MAS. En + y - exige el primer término que sea columna y permite omitir casillas directas para llenar después. En SUMA, PROMEDIO, MIN y MAX basta un dato numérico. En esa columna deja las celdas vacías: el código las calcula.",
    ),
  llenar: z.boolean().optional().describe("true si la llena quien recibe el archivo: sale en amarillo."),
  sumar: z.boolean().optional().describe("true para sumarla en la fila de total. No escribas tú la fila de total."),
});

const entradaNueva = z.object({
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
          .describe("Una lista por fila, con una celda por columna en el mismo orden. Sin filas de promedio, mínimo ni total. Vacía (\"\") la que se llena o se calcula. Números sin separador de miles y con punto decimal y un cero adicional si hay exactamente tres decimales. Porcentajes siempre con %, fechas en AAAA-MM-DD."),
      }),
    )
    .min(1)
    .max(8),
  fuentes: z.array(z.string().trim().min(1)).max(40).optional().describe("De dónde sale cada dato y qué quedó por fuera. Va en una hoja aparte, solo en uno interno."),
});

export type LibroGuardado = z.infer<typeof entradaNueva> & { versionNumeros?: 2 };

/** leerDocumentoGenerado devuelve las cifras que se veían en el archivo anterior.
 * La versión se guarda con la fuente y nunca se le pide al modelo. */
export const libroEntrada = entradaNueva.extend({ versionNumeros: z.literal(2).optional() }).transform(({ versionNumeros, ...libro }) => {
  for (const h of libro.hojas) {
    for (const [i, { tipo, formula }] of h.columnas.entries()) {
      if (formula || tipo === "texto" || tipo === "fecha") continue;
      for (const fila of h.filas) {
        // En la versión 2 el punto ya era decimal. Desambiguar sin cambiar su valor.
        if (versionNumeros) {
          if (tipo !== "porcentaje" && /^-?[1-9]\d{0,2}\.\d{3}$/.test(fila[i]?.trim())) fila[i] = fila[i].trim() + "0";
          continue;
        }
        const n = numeroDe(fila[i] ?? "", tipo);
        if (n !== null) {
          const cifra = n.toLocaleString("en-US", { style: tipo === "porcentaje" ? "percent" : "decimal", useGrouping: false, maximumSignificantDigits: tipo === "porcentaje" ? 15 : 17 });
          fila[i] = cifra.replace(/^(-?[1-9]\d{0,2}\.\d{3})$/, "$10");
        }
      }
    }
  }
  return libro;
});

const textosDelLibro = (libro: LibroGuardado) => [libro.titulo, libro.subtitulo ?? "", ...libro.hojas.flatMap((h) => [h.nombre, h.titulo ?? "", ...(h.instrucciones ?? []), ...h.columnas.map((c) => c.titulo), ...h.filas.flat()])];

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

    try {
      formulasDe(h.columnas);
    } catch (error) {
      if (error instanceof FormulaInvalidaError) return error.message;
      throw error;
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
  return problemaDeDatos(libro.hojas);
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

/** La columna dice «con IVA» y solo trae el impuesto: el total sale en la sexta parte. */
const avisosConIva = (libro: LibroGuardado) =>
  libro.hojas.flatMap((h) => soloDanElIva(h.columnas).map((t) => `En la hoja "${h.nombre}", "${t}" solo da el IVA y no le suma el valor. Multiplica por 1 más la tarifa, como 1.19, o suma el valor y su IVA.`));

const TARIFAS_IVA = [0.05, 0.08, 0.16, 0.19];

/** El libro trae la tarifa como 0,19 y Hugo escribe 0.19%. En la hoja se ve «0 %» y el proveedor cotiza sin IVA. */
const avisosDeTarifa = (libro: LibroGuardado) =>
  libro.hojas.flatMap((h) =>
    h.columnas.flatMap((c, i) => {
      if (c.formula || c.tipo !== "porcentaje" || !/\biva\b/.test(plano(c.titulo))) return [];
      const k = h.filas.findIndex((f) => TARIFAS_IVA.some((t) => Math.abs((datoExcel(f[i] ?? "", "porcentaje") ?? 0) * 100 - t) < 1e-9));
      return k < 0 ? [] : [`En la hoja "${h.nombre}", fila ${k + 1}, "${c.titulo}" dice ${h.filas[k][i].trim()}, que es menos del 1 %. Un 0.19 del libro es 19%.`];
    }),
  );

export const avisosDeIva = (libro: LibroGuardado) => [...avisosConIva(libro), ...avisosDeTarifa(libro)];

/** Avisos por fórmulas que quedan vacías en filas donde Hugo ya dio datos, mientras otras filas sí dan valor. */
export function avisosFormulasVacias(libro: LibroGuardado): string[] {
  const lineas: string[] = [];
  for (const h of libro.hojas) {
    const datos = h.filas.map((f) => f.map((v, i) => celdaExcel(v, h.columnas[i])));
    for (const v of formulasVaciasEnHoja(h.columnas, datos)) {
      const cascada = v.afectaSumadas.length ? ` (y deja fuera del total a ${v.afectaSumadas.map((t) => `"${t}"`).join(", ")})` : "";
      const faltan = v.faltan.map((t) => `"${t}"`).join(", ");
      const causa =
        v.motivo === "vacia"
          ? v.operacion === "resta"
            ? `porque falta ${faltan}.`
            : v.operacion === "suma"
              ? `porque falta ${faltan}. Usa PROMEDIO o SUMA para pasar por alto las casillas vacías, o completa el dato si lo tienes.`
              : `porque falta ${faltan}. Completa el dato si lo tienes.`
          : v.motivo === "texto"
            ? v.operacion === "resta"
              ? `porque ${faltan} tiene texto.`
              : v.operacion === "suma"
                ? `porque ${faltan} tiene texto. Usa PROMEDIO o SUMA para pasar por alto ese texto, o escribe un número.`
                : `porque ${faltan} tiene texto. Escribe un número.`
            : "por división por cero. Revisa el divisor en esa fila.";
      lineas.push(`En la hoja "${h.nombre}", fila ${v.fila}, la fórmula de "${v.columna}" queda vacía${cascada} ${causa}`);
      if (lineas.length === 6) return lineas;
    }
  }
  return lineas;
}

/** Opciones para usos sin turno (como MCP), donde no hay memoria entre llamadas. */
export type OpcionesHerramientaExcel = {
  /** Sin memoria en el proceso: devuelve los avisos revisables en `avisos` y exige `aceptarAvisos: true` para entregar. */
  sinMemoria?: boolean;
  /** Solo con `sinMemoria`: true acepta los avisos revisables (IVA, fórmulas vacías, cotejo). Los errores duros siguen bloqueando. */
  aceptarAvisos?: boolean;
};

/** `entregar` guarda el archivo con su contenido y lo deja como descarga del turno. `archivos` son los nombres del expediente. */
export function herramientaExcel(
  entregar: (libro: LibroGuardado, bytes: Uint8Array, revision?: readonly string[]) => Promise<ArchivoHugo>,
  archivos: readonly string[] = [],
  librosAbiertos: () => readonly LibroAbierto[] = () => [],
  opciones?: OpcionesHerramientaExcel,
) {
  /** Huellas ya devueltas por filas faltantes, cifras distintas o fórmulas vacías: si Hugo repite igual, se entrega con ese aviso. */
  const devueltosRevisables = new Set<string>();
  return tool({
    description:
      "Crea un Excel (.xlsx) terminado: título, instrucciones, encabezado fijo, formato de pesos, fórmulas, celdas amarillas para llenar, total y varias hojas. " +
      `Sirve para el cuadro que llena un proveedor, el estudio de mercado con el promedio de las cotizaciones, un presupuesto, un cronograma, una lista de chequeo o un plan de trabajo. Hasta ${MAX_FILAS} filas por hoja.`,
    inputSchema: entradaNueva,
    execute: async (entrada, { abortSignal }): Promise<{ archivos: ArchivoHugo[]; cuentas?: ReturnType<typeof cuentasDe>; notaCuentas?: string; aviso?: string; avisos?: string[]; revision?: string[]; cotejadas?: CotejoHoja[]; sinRevisar?: string[]; error?: string }> => {
      // Las fuentes nombran archivos del expediente: no le llegan a un proveedor aunque Hugo las escriba.
      const escrito = entrada.para === "externo" ? { ...entrada, fuentes: undefined } : entrada;
      const problema = problemaDelLibro(escrito);
      if (problema) return { archivos: [], error: `${problema} Corrígelo y vuelve a llamar la herramienta.` };

      const cotejo = cotejarFilasConFuentes(escrito.hojas, librosAbiertos());
      const discrepanciasMcp = opciones?.sinMemoria
        ? cotejo.cotejadas.flatMap((c) =>
            c.columnasDiscrepantes.map(
              (d) =>
                `En la hoja "${c.hoja}", la columna "${d.columna}" coincide en título con ${c.documento} (${c.hojaFuente}) pero la mayoría de sus cifras difiere: ${d.ejemplos.join(", ")}.`,
            ),
          )
        : [];
      const lineasRevision = [...avisosDeIva(escrito), ...avisosFormulasVacias(escrito), ...lineasDeCotejo(cotejo.hallazgos), ...discrepanciasMcp];
      if (lineasRevision.length) {
        if (opciones?.sinMemoria) {
          if (!opciones.aceptarAvisos) {
            return {
              archivos: [],
              avisos: lineasRevision,
              cotejadas: cotejo.cotejadas,
              sinRevisar: cotejo.sinRevisar,
              error: `${lineasRevision.join(" ")} Corrígelo y vuelve a llamar la herramienta. Si la persona confirma que va así, repite con aceptarAvisos en true: quedará anotado como aviso visible para el equipo.`,
            };
          }
        } else {
          const huella = JSON.stringify([escrito.titulo, lineasRevision]);
          if (!devueltosRevisables.has(huella)) {
            devueltosRevisables.add(huella);
            return {
              archivos: [],
              error: `${lineasRevision.join(" ")} Corrígelo y vuelve a llamar la herramienta. Si lo dejaste así a propósito, vuelve a llamar igual y se entrega con ese aviso para el equipo.`,
            };
          }
        }
      }

      const { libro, sinCorregir } = await conTildes(escrito, abortSignal);
      let bytes: Uint8Array;
      let cuentas: ReturnType<typeof cuentasDe>;
      try {
        const hojas = libro.hojas.map((h) => ({ ...h, filas: h.filas.map((f) => f.map((v, i) => celdaExcel(v, h.columnas[i]))) }));
        bytes = await xlsxHugo({ ...libro, hojas });
        cuentas = cuentasDe(hojas);
      } catch (error) {
        if (error instanceof FormulaInvalidaError) return { archivos: [], error: `${error.message} Corrígelo y vuelve a llamar la herramienta.` };
        throw error;
      }
      try {
        const nombrados = libro.para === "externo" ? avisosExternos(textosDelLibro(libro), "Corrígelo con generarExcel", archivos) : null;
        const avisoRevision = lineasRevision.length
          ? `Se entregó con este aviso visible para el equipo bajo tu respuesta: ${lineasRevision.join(" ")} No digas que el total incluye esa fila ni que no falta nada.`
          : null;
        const avisoSinRevisar = cotejo.sinRevisar.length
          ? `No se alcanzó a cotejar las filas con ${cotejo.sinRevisar.join(", ")} por límite de tamaño o tiempo.`
          : null;
        const aviso = [nombrados, avisoRevision, avisoSinRevisar, sinCorregir && "No se pudieron revisar todas las tildes. Dile al equipo que revise la ortografía antes de enviarlo."].filter(Boolean).join(" ");
        return {
          archivos: [await entregar({ ...libro, versionNumeros: 2 }, bytes, lineasRevision)],
          ...(cuentas.length && { cuentas, notaCuentas: "Es lo que dan las fórmulas del archivo. Usa estas cifras en la respuesta, no hace falta abrirlo para comprobarlas." }),
          ...(opciones?.sinMemoria && lineasRevision.length > 0 && { revision: lineasRevision }),
          ...(opciones?.sinMemoria && { cotejadas: cotejo.cotejadas }),
          ...(opciones?.sinMemoria && cotejo.sinRevisar.length > 0 && { sinRevisar: cotejo.sinRevisar }),
          ...(aviso && { aviso }),
        };
      } catch (error) {
        console.error("No se pudo guardar el Excel", error);
        return { archivos: [], error: "El Excel se armó pero no se pudo guardar. Intenta de nuevo." };
      }
    },
  });
}
