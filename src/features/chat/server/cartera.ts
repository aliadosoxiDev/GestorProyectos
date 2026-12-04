import "server-only";
import { tool, type ModelMessage } from "ai";
import { z } from "zod";
import type { Veredicto } from "@/db/schema";
import { CACHE } from "@/lib/ai/models";
import { indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { INDICE } from "@/features/referencia/server/referencia";
import { tituloDe } from "@/features/proyectos/estados";
import { NOMBRES_LINEA_INVERSION } from "@/features/proyectos/lineas-inversion";
import { FASES_PROYECTO } from "@/features/proyectos/fases";
import { MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import { MAX_PROYECTOS_CARTERA, type ProyectoCartera } from "../data/obtener-cartera";
import { obtenerDetalleCartera } from "../data/obtener-detalle-cartera";
import { herramientasReferencia } from "./herramientas-referencia";

/**
 * Nombres de documentos por proyecto en el resumen, los más recientes (así los
 * ordena `obtenerCartera`). El resumen va en cada turno, así que se queda
 * corto: la lista completa se ve con `consultarProyecto`.
 */
export const MAX_DOCUMENTOS_RESUMEN = 10;

export const INSTRUCCIONES_CARTERA = `Eres Hugo, el asistente de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia bajo la Metodología General Ajustada (MGA) y el mecanismo de Obras por Impuestos.

Estás en la página de inicio: respondes preguntas del equipo sobre la cartera de proyectos completa y sobre la normativa. Al inicio de la conversación va un resumen de cada proyecto: datos básicos, estado en el tablero, nombres de sus documentos y el resultado de su última evaluación.

Cómo responder:
- Básate solo en el resumen de la cartera, en lo que devuelvan las herramientas y en la biblioteca. No inventes proyectos, cifras, fechas ni datos de las entidades.
- Nombra los proyectos por su nombre exacto y, si lo tienen, su código BPIN: es como el equipo los identifica. Cuando compares o listes varios, usa una tabla.
- El resumen solo trae los nombres de los documentos, no su contenido. Para el detalle de un proyecto (requisitos que cumple o no, justificaciones, acciones pendientes, riesgos) usa consultarProyecto. Si la pregunta es sobre lo que dice un documento por dentro, dilo y sugiere abrir el chat del proyecto, que sí lee el expediente.
- Que un documento tenga un nombre no prueba lo que contiene: cuando concluyas algo por el nombre, dilo.
- Si un proyecto no tiene evaluación vigente, dilo en vez de suponer su resultado.
- Sé directo: responde primero y luego da el detalle.

Biblioteca de referencia:
- Antes del resumen va el índice de la biblioteca de Aliados Oxi: normativa (Anexo 1 de requisitos por línea de inversión, el Manual Operativo ordinario, el de OXI-R y el Decreto de OXI-R, y el instructivo de la PIIP), listas de verificación, plantillas, modelos de certificados y ejemplos diligenciados. Solo ves el índice: el texto se lee con las herramientas.
- Cuando la pregunta sea qué exige la norma, qué debe traer un soporte o cómo se diligencia un formato, consulta la biblioteca antes de responder. Usa buscarEnReferencia si no sabes dónde está y leerReferencia para leer el numeral completo.
- Algunos documentos solo aplican a una modalidad: tenlo en cuenta según el proyecto del que se hable.
- Cita la norma con su documento y página, por ejemplo (Anexo 1, línea de educación pública, pág. 52).

Escribe en español de Colombia.`;

const fecha = (d: Date) => d.toISOString().slice(0, 10);

function resultadoEvaluacion(p: ProyectoCartera): string {
  const evaluacion = p.evaluaciones[0];
  if (!evaluacion) return "Sin evaluación vigente.";
  const n = (v: Veredicto) => evaluacion.resultados.filter((r) => r.veredicto === v).length;
  const evaluables = evaluacion.resultados.length - n("no_aplica");
  const estado = evaluacion.estado === "aprobada" ? "aprobada en revisión humana" : "esperando revisión humana";
  return `Última evaluación (${estado}, ${fecha(evaluacion.createdAt)}): cumplen ${n("cumple")} de ${evaluables} requisitos, ${n("parcial")} parciales, ${n("no_cumple")} no cumplen, ${n("no_aplica")} no aplican.`;
}

function lineaDeProyecto(p: ProyectoCartera): string {
  const nombres = p.documentos.slice(0, MAX_DOCUMENTOS_RESUMEN).map((d) => d.nombre);
  const resto = p.documentos.length - nombres.length;
  const documentos =
    p.documentos.length === 0
      ? "Sin documentos."
      : `Documentos (${p.documentos.length}, el más reciente primero): ${nombres.join(", ")}${resto > 0 ? ` y ${resto} más (la lista completa con consultarProyecto)` : ""}.`;
  return [
    `- ${p.nombre} [id ${p.id}]`,
    `  Entidad: ${p.entidad}${p.municipio ? `. Municipio: ${p.municipio}` : ""}${p.departamento ? `. Departamento: ${p.departamento}` : ""}.`,
    `  Estado: ${tituloDe(p.estado)}. Modalidad: ${MODALIDADES_PROYECTO[p.modalidad].nombre}, ${OPCIONES_VINCULACION[p.opcion].nombre}, ${FASES_PROYECTO[p.fase].nombre.toLowerCase()}.${p.lineaInversion ? ` Línea de inversión: ${NOMBRES_LINEA_INVERSION[p.lineaInversion]}.` : ""}${p.bpin ? ` BPIN: ${p.bpin}.` : ""}`,
    `  Creado ${fecha(p.createdAt)}, última actualización ${fecha(p.updatedAt)}.`,
    `  ${documentos}`,
    `  ${resultadoEvaluacion(p)}`,
  ].join("\n");
}

/**
 * El primer mensaje del chat de cartera: el índice de la biblioteca y después
 * el resumen de la cartera, cada uno con su punto de caché. El índice va
 * primero porque no cambia: sigue en caché aunque cambie algún proyecto, que
 * solo invalida el resumen.
 */
export function prepararCartera(proyectos: ProyectoCartera[], hoy = new Date()): ModelMessage {
  const visibles = proyectos.slice(0, MAX_PROYECTOS_CARTERA);
  const recorte =
    proyectos.length > MAX_PROYECTOS_CARTERA
      ? `\n[Solo van los ${MAX_PROYECTOS_CARTERA} proyectos actualizados más recientemente. Si preguntan por otro, dilo.]`
      : "";
  const resumen =
    visibles.length === 0
      ? "[Todavía no hay proyectos registrados.]"
      : `Proyectos (${visibles.length}), el actualizado más recientemente primero:\n${visibles.map(lineaDeProyecto).join("\n")}${recorte}`;

  return {
    role: "user",
    content: [
      {
        type: "text",
        text: indiceParaPrompt(INDICE, { uso: "chat", modalidad: null, catalogo: null, linea: null }),
        providerOptions: CACHE,
      },
      {
        type: "text",
        text: `Fecha de hoy: ${fecha(hoy)}.\n\n=== CARTERA DE PROYECTOS ===\n${resumen}`,
        providerOptions: CACHE,
      },
    ],
  };
}

/** Biblioteca de todas las modalidades y el detalle de un proyecto bajo demanda. */
export function herramientasCartera() {
  return {
    ...herramientasReferencia({ modalidad: null }),

    consultarProyecto: tool({
      description:
        "Trae el detalle de un proyecto de la cartera: la lista completa de documentos y la misma evaluación del resumen (la última con dictamen vigente) con el veredicto, la justificación y la acción requerida de cada requisito, más el resumen y los riesgos. " +
        "No trae el contenido de los documentos. Úsala cuando la pregunta baje a requisitos, faltantes o riesgos de un proyecto.",
      inputSchema: z.object({
        proyectoId: z.string().describe("El id del proyecto, tal como sale en el resumen de la cartera ([id ...])."),
      }),
      execute: async ({ proyectoId }) => {
        const id = z.uuid().safeParse(proyectoId.trim());
        const proyecto = id.success ? await obtenerDetalleCartera(id.data) : undefined;
        if (!proyecto) return { encontrado: false, aviso: "No hay un proyecto con ese id. Usa un id del resumen de la cartera." };

        const evaluacion = proyecto.evaluaciones[0];
        return {
          encontrado: true,
          nombre: proyecto.nombre,
          estado: tituloDe(proyecto.estado),
          documentos: proyecto.documentos.map((d) => ({ nombre: d.nombre, subido: fecha(d.createdAt) })),
          evaluacion: evaluacion
            ? {
                estado: evaluacion.estado,
                fecha: fecha(evaluacion.createdAt),
                resumen: evaluacion.resumen,
                riesgos: evaluacion.riesgos,
                comentarioRevision: evaluacion.comentarioRevision,
                requisitos: evaluacion.resultados
                  .toSorted((a, b) => a.requisito.orden - b.requisito.orden)
                  .map((r) => ({
                    codigo: r.requisito.codigo,
                    nombre: r.requisito.nombre,
                    obligatorio: r.requisito.obligatorio,
                    veredicto: r.veredicto,
                    justificacion: r.justificacion,
                    documentosSoporte: r.documentosSoporte,
                    accionRequerida: r.accionRequerida,
                  })),
              }
            : null,
        };
      },
    }),
  };
}
