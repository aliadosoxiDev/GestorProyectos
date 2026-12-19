import "server-only";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import type { EtapaRequisito, RespuestaComprobacion, ResultadoRequisito, Veredicto } from "@/db/schema";
import { textoPendiente, type VeredictoEnEtapa } from "../domain/exigencia";
import { convertirDocumento } from "@/lib/documentos/compilador-latex";
import { escaparLatex, escaparLatexParrafos } from "@/lib/latex";
import { FILTROS_REQUISITOS, pasaFiltro, type FiltroRequisitos } from "../domain/filtro-requisitos";
import { textoPlano } from "../domain/texto-plano";

/**
 * El detalle por requisito de la última evaluación como descarga: Excel para
 * filtrar y trabajar las acciones, PDF para compartir y Word para editar. Se
 * arma cada vez desde lo guardado y respeta el filtro que se está viendo.
 */

export const FORMATOS_DETALLE = {
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  pdf: { mime: "application/pdf" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
} as const;

export type FormatoDetalle = keyof typeof FORMATOS_DETALLE;

export const esFormatoDetalle = (valor: string | null): valor is FormatoDetalle => valor !== null && Object.hasOwn(FORMATOS_DETALLE, valor);

type Resultado = Pick<
  ResultadoRequisito,
  "codigo" | "nombre" | "obligatorio" | "justificacion" | "documentosSoporte" | "accionRequerida" | "votos" | "discrepancias" | "comprobaciones"
> & {
  /** Como se cuenta en la etapa del proyecto (ver `enEtapa`). */
  veredicto: VeredictoEnEtapa;
  /** El que dio el evaluador, sobre el que votaron las corridas. */
  veredictoEvaluador: Veredicto;
  requisito: { exigibleDesde: EtapaRequisito };
};

export type DatosDetalle = {
  proyecto: string;
  fecha: Date;
  filtro: FiltroRequisitos;
  /** Ya ordenados como en la tabla. */
  resultados: Resultado[];
};

const VEREDICTO: Record<VeredictoEnEtapa, string> = { cumple: "Cumple", parcial: "Parcial", no_cumple: "No cumple", no_aplica: "No aplica", pendiente: "Pendiente" };

/** "Pendiente. Se exige desde Formulación", o el veredicto sin más. */
const veredictoTexto = (r: Resultado) => (r.veredicto === "pendiente" ? `${VEREDICTO.pendiente}. ${textoPendiente(r.requisito.exigibleDesde)}` : VEREDICTO[r.veredicto]);
const RESPUESTA: Record<RespuestaComprobacion, string> = { si: "Sí", no: "No", no_aplica: "No aplica" };

const suma = (votos: Record<string, number>) => Object.values(votos).reduce((a, b) => a + b, 0);

const deCorridas = (votos: Record<string, number>, elegido: string) => {
  const total = suma(votos);
  return `${votos[elegido]} de ${total} ${total === 1 ? "corrida" : "corridas"}`;
};

/** "2 de 3 corridas", o vacío si la evaluación fue de una sola corrida. */
function consenso(r: Resultado) {
  if (!r.votos) return "";
  return deCorridas(r.votos, r.veredictoEvaluador);
}

const limpio = (texto: string) => textoPlano(texto).trim();

function discrepancia(d: Resultado["discrepancias"][number]) {
  const titulo =
    d.corridas === 0
      ? "Evaluación incompleta"
      : `${d.corridas === 1 ? "Una corrida dijo" : `${d.corridas} corridas dijeron`} ${VEREDICTO[d.veredicto].toLowerCase()}`;
  return { titulo, texto: limpio(d.justificacion) };
}

function comprobacion(c: Resultado["comprobaciones"][number]) {
  const dividida = c.votos !== null && c.votos[c.respuesta] < suma(c.votos);
  return {
    respuesta: RESPUESTA[c.respuesta],
    pregunta: c.pregunta.trim(),
    evidencia: limpio(c.evidencia),
    fuente: c.fuente.trim(),
    votos: dividida && c.votos ? deCorridas(c.votos, c.respuesta) : "",
  };
}

const fechaLarga = (fecha: Date) => fecha.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" });

const etiquetaFiltro = (filtro: FiltroRequisitos) => FILTROS_REQUISITOS.find((f) => f.id === filtro)?.etiqueta ?? "Todos";

function conteos(resultados: Resultado[]) {
  const de = (v: VeredictoEnEtapa) => resultados.filter((r) => r.veredicto === v).length;
  return [
    ["Cumplen", de("cumple")],
    ["Parciales", de("parcial")],
    ["Faltan", de("no_cumple")],
    ["Pendientes", de("pendiente")],
    ["No aplican", de("no_aplica")],
  ] as const;
}

/* -------------------------------------------------------------------------- */
/*                                    Excel                                    */
/* -------------------------------------------------------------------------- */

export async function libroDetalle({ proyecto, fecha, filtro, resultados }: DatosDetalle): Promise<Uint8Array> {
  const encabezado = [
    "Código",
    "Requisito",
    "Tipo",
    "Veredicto",
    "Consenso",
    "Justificación",
    "Comprobaciones",
    "Discrepancias entre corridas",
    "Documentos soporte",
    "Acción requerida",
  ];
  const filas = resultados.map((r) => [
    r.codigo,
    r.nombre,
    r.obligatorio ? "Obligatorio" : "Opcional",
    veredictoTexto(r),
    consenso(r),
    limpio(r.justificacion),
    r.comprobaciones
      .map(comprobacion)
      .map((c) => [`${c.respuesta}. ${c.pregunta}`, c.evidencia, [c.fuente, c.votos].filter(Boolean).join(". ")].filter(Boolean).join("\n"))
      .join("\n\n"),
    r.discrepancias.map(discrepancia).map((d) => `${d.titulo}. ${d.texto}`).join("\n\n"),
    r.documentosSoporte.join("\n"),
    r.accionRequerida?.trim() || "Ninguna",
  ]);

  const titulo = [
    ["Detalle por requisito"],
    [`Proyecto: ${proyecto}`],
    [`Evaluación del ${fechaLarga(fecha)}${filtro === "todos" ? "" : `. Filtro: ${etiquetaFiltro(filtro)}`}`],
    [],
  ];
  /** Número (desde 1) de la fila de encabezados. */
  const filaEncabezado = titulo.length + 1;
  const hoja = XLSX.utils.aoa_to_sheet([...titulo, encabezado, ...filas]);
  hoja["!cols"] = [12, 40, 12, 12, 16, 70, 70, 50, 36, 60].map((wch) => ({ wch }));
  hoja["!autofilter"] = {
    ref: XLSX.utils.encode_range({ s: { r: filaEncabezado - 1, c: 0 }, e: { r: filaEncabezado - 1 + filas.length, c: encabezado.length - 1 } }),
  };

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Detalle por requisito");
  return conEstilos(new Uint8Array(XLSX.write(libro, { type: "array", bookType: "xlsx" })), filaEncabezado);
}

/**
 * SheetJS Community no escribe estilos: se agregan sobre el XML. Título y
 * encabezado en negrita, textos ajustados a la celda y alineados arriba, y el
 * encabezado fijo al desplazarse.
 */
async function conEstilos(bytes: Uint8Array, filaEncabezado: number) {
  const zip = await JSZip.loadAsync(bytes);
  const leer = (ruta: string) => {
    const archivo = zip.file(ruta);
    if (!archivo) throw new Error(`El libro no tiene ${ruta}`);
    return archivo.async("string");
  };

  const estilos = (await leer("xl/styles.xml"))
    .replace(/<fonts count="1">(<font>[\s\S]*?<\/font>)<\/fonts>/, (_, f: string) => `<fonts count="2">${f}${f.replace("<font>", "<font><b/>")}</fonts>`)
    .replace(
      /<cellXfs count="1">(<xf\b[^>]*\/>)<\/cellXfs>/,
      (_, xf: string) =>
        `<cellXfs count="3">${xf}<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
        `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>`,
    );
  zip.file("xl/styles.xml", estilos);

  const ruta = "xl/worksheets/sheet1.xml";
  const hoja = (await leer(ruta))
    .replace(/<c r="([A-Z]+)(\d+)"/g, (celda, columna: string, fila: string) => {
      const n = Number(fila);
      const estilo = n === 1 || n === filaEncabezado ? 1 : n > filaEncabezado ? 2 : 0;
      return estilo ? `<c r="${columna}${fila}" s="${estilo}"` : celda;
    })
    .replace(
      /<sheetView workbookViewId="0"\/>/,
      `<sheetView workbookViewId="0"><pane ySplit="${filaEncabezado}" topLeftCell="A${filaEncabezado + 1}" activePane="bottomLeft" state="frozen"/></sheetView>`,
    );
  zip.file(ruta, hoja);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/* -------------------------------------------------------------------------- */
/*                                PDF y Word                                   */
/* -------------------------------------------------------------------------- */

/**
 * Fuente LaTeX: una tabla de resumen y después cada requisito con su detalle.
 * Pandoc la pasa a Word. Las filas terminan en `\tabularnewline` y no en `\\`
 * con `\arraybackslash`: con este, Pandoc se come el primer número de la
 * última columna ("1 de 3" sale "de 3").
 */
export function fuenteDetalle({ proyecto, fecha, filtro, resultados }: DatosDetalle): string {
  const datos = [
    `\\textbf{Proyecto:} ${escaparLatex(proyecto)}`,
    `\\textbf{Evaluación:} ${escaparLatex(fechaLarga(fecha))}`,
    filtro === "todos" ? "" : `\\textbf{Filtro:} ${escaparLatex(etiquetaFiltro(filtro))}`,
    `\\textbf{Requisitos:} ${resultados.length}. ${conteos(resultados)
      .filter(([, n]) => n > 0)
      .map(([etiqueta, n]) => `${etiqueta} ${n}`)
      .join(", ")}`,
  ].filter(Boolean);

  const resumen = resultados
    .map((r) => [r.codigo, r.nombre, veredictoTexto(r), consenso(r)].map(escaparLatex).join(" & ") + " \\tabularnewline")
    .join("\n");

  const detalle = resultados.map((r) => {
    const partes: string[] = [`\\subsection*{${escaparLatex(`${r.codigo}. ${r.nombre}`)}}`];
    partes.push(
      `\\textbf{Veredicto:} ${escaparLatex([veredictoTexto(r), consenso(r), r.obligatorio ? "" : "Opcional"].filter(Boolean).join(". "))}`,
    );
    partes.push(`\\textbf{Justificación}\n\n${escaparLatexParrafos(limpio(r.justificacion)) || "Sin justificación."}`);
    if (r.comprobaciones.length > 0) {
      const items = r.comprobaciones.map(comprobacion).map((c) => {
        const pie = [c.fuente, c.votos].filter(Boolean).join(". ");
        return `\\item \\textbf{${escaparLatex(c.respuesta)}.} ${escaparLatex(c.pregunta)}${c.evidencia ? ` ${escaparLatex(c.evidencia)}` : ""}${pie ? ` \\emph{${escaparLatex(pie)}}` : ""}`;
      });
      partes.push(`\\textbf{Comprobaciones}\n\\begin{itemize}\n${items.join("\n")}\n\\end{itemize}`);
    }
    if (r.discrepancias.length > 0) {
      const items = r.discrepancias.map(discrepancia).map((d) => `\\item \\textbf{${escaparLatex(d.titulo)}.} ${escaparLatex(d.texto)}`);
      partes.push(`\\textbf{Discrepancias entre corridas}\n\\begin{itemize}\n${items.join("\n")}\n\\end{itemize}`);
    }
    if (r.documentosSoporte.length > 0) partes.push(`\\textbf{Documentos soporte:} ${escaparLatex(r.documentosSoporte.join(", "))}`);
    partes.push(`\\textbf{Acción requerida}\n\n${escaparLatexParrafos(r.accionRequerida?.trim() || "Ninguna.")}`);
    return partes.join("\n\n");
  });

  return String.raw`\documentclass[10pt,letterpaper]{article}
\usepackage[margin=2.2cm]{geometry}
\usepackage{fontspec}
\setmainfont{Lato}
\usepackage[spanish,es-noshorthands]{babel}
\usepackage{parskip}
\usepackage{longtable}
\usepackage{booktabs}
\usepackage{array}
\setlength{\emergencystretch}{3em}
\begin{document}
\section*{Detalle por requisito}

${datos.join("\n\n")}

\begin{longtable}{@{}>{\raggedright}p{2.2cm}>{\raggedright}p{8.6cm}>{\raggedright}p{2.4cm}>{\raggedright}p{2.6cm}@{}}
\toprule
\textbf{Código} & \textbf{Requisito} & \textbf{Veredicto} & \textbf{Consenso} \tabularnewline
\midrule
\endhead
${resumen}
\bottomrule
\end{longtable}

${detalle.join("\n\n")}
\end{document}`;
}

/* -------------------------------------------------------------------------- */
/*                                  Descarga                                   */
/* -------------------------------------------------------------------------- */

/** Arma el archivo con los requisitos que pasan el filtro. */
export async function generarDetalle(formato: FormatoDetalle, datos: DatosDetalle, cancelar?: AbortSignal) {
  const filtrados = { ...datos, resultados: datos.resultados.filter((r) => pasaFiltro(r, datos.filtro)) };
  const bytes = formato === "xlsx" ? await libroDetalle(filtrados) : await convertirDocumento(fuenteDetalle(filtrados), formato, cancelar);
  const limpioNombre = datos.proyecto.replace(/[\\/:*?"<>|\n\r]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  const sufijo = datos.filtro === "todos" ? "" : ` (${etiquetaFiltro(datos.filtro)})`;
  return { bytes, nombre: `Detalle por requisito ${limpioNombre}${sufijo}.${formato}`, tipo: FORMATOS_DETALLE[formato].mime };
}

/** El archivo como descarga, con su nombre en UTF-8 y uno simple para los navegadores viejos. */
export function respuestaDetalle(formato: FormatoDetalle, generado: Awaited<ReturnType<typeof generarDetalle>>) {
  return new Response(new Uint8Array(generado.bytes), {
    headers: {
      "Content-Type": generado.tipo,
      "Content-Disposition": `attachment; filename="detalle-requisitos.${formato}"; filename*=UTF-8''${encodeURIComponent(generado.nombre)}`,
      "Cache-Control": "no-store",
    },
  });
}
