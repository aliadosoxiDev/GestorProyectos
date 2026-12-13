import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { RiesgoEvaluacion } from "@/db/schema";
import { cumplimientoDe, evaluacionDesactualizada } from "@/features/evaluaciones/pasos";
import { evaluacionSinCambios, motivoParaNoEvaluar } from "@/features/evaluaciones/server/lanzar-evaluacion";
import { textoFicha } from "@/features/ideacion/server/ficha";
import { conEstadoVigente } from "@/features/presupuesto/estado";
import { motivoParaNoArmar } from "@/features/presupuesto/server/lanzar-armado";
import { textoPresupuesto } from "@/features/presupuesto/texto-agentes";
import { indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import type { ContextoFase } from "../data/obtener-contexto-fase";
import { herramientaLeerDocumento, textoListaExpediente } from "./expediente";
import type { registroAccion } from "./conversar-fase";

export const INSTRUCCIONES_ESTRUCTURACION = `Eres Hugo, de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA). Trabajas con el equipo en la etapa de Estructuración: reunir el expediente, armar el presupuesto y el cronograma y contrastar los soportes con el catálogo de requisitos de la modalidad antes de pasar a Formulación.

En cada mensaje decides qué hacer:
- Contestar: qué falta, por qué un requisito no cumple, qué debe traer un soporte, qué dice un documento, cómo quedó el presupuesto. Contesta con la evaluación, el presupuesto y el expediente de abajo. Para el detalle de un requisito (justificación, soportes que se revisaron y comprobaciones) usa leerRequisitos.
- Evaluar el expediente con evaluarExpediente: cuando el equipo lo pide o cuando subió documentos después de la última evaluación y quiere saber cómo queda. La evaluación corre aparte y tarda unos minutos. Si nada cambió desde la anterior, la herramienta te lo dice: cuéntale al equipo y ofrece evaluar de todos modos solo si lo pide.
- Armar el presupuesto y el cronograma con armarPresupuesto: cuando el equipo lo pide o subió cotizaciones o estudios nuevos. Lo que el equipo corrigió a mano se conserva. Corre aparte y tarda unos minutos.
- Lanza una acción solo si el equipo la pide o la confirma. Si crees que conviene, propónla y ofrécela con sugerirRespuestas.

No cambias tú los veredictos de la evaluación ni las cifras del presupuesto: el equipo corrige una cifra en la tabla del presupuesto, y un veredicto cambia al volver a evaluar con los soportes que faltaban.`;

const VEREDICTO: Record<string, string> = {
  cumple: "cumple",
  parcial: "parcial",
  no_cumple: "no cumple",
  no_aplica: "no aplica",
};

function textoRiesgo(r: RiesgoEvaluacion) {
  return `- ${r.severidad ? `[${r.severidad}] ` : ""}${r.codigo ? `${r.codigo}: ` : ""}${r.descripcion}`;
}

/** La evaluación vigente como la lee Hugo: el resumen, lo que no cumple y los riesgos. El detalle va por leerRequisitos. */
function textoEvaluacion(evaluacion: ContextoFase["evaluacion"], desactualizada: boolean): string {
  if (!evaluacion) return "=== EVALUACIÓN DEL EXPEDIENTE ===\nTodavía no se ha evaluado.";
  const fecha = evaluacion.createdAt.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });
  const cabecera = `=== EVALUACIÓN DEL EXPEDIENTE (${evaluacion.estado}, del ${fecha}) ===`;
  if (evaluacion.estado === "pendiente" || evaluacion.estado === "en_curso") return `${cabecera}\nLa evaluación está corriendo.`;
  if (evaluacion.estado === "fallida") return `${cabecera}\nLa evaluación falló: ${evaluacion.error ?? "sin detalle"}.`;
  const { cumplen, evaluables } = cumplimientoDe(evaluacion.resultados);
  const pendientes = evaluacion.resultados
    .filter((r) => r.veredicto === "parcial" || r.veredicto === "no_cumple")
    .sort((a, b) => a.codigo.localeCompare(b.codigo))
    .map((r) => `- ${r.codigo} ${r.nombre}${r.obligatorio ? "" : " (opcional)"}: ${VEREDICTO[r.veredicto]}${r.accionRequerida ? `. Acción: ${r.accionRequerida}` : ""}`);
  return [
    cabecera,
    `${cumplen} de ${evaluables} requisitos cumplen.`,
    evaluacion.resumen ? `Resumen: ${evaluacion.resumen}` : "",
    desactualizada ? "Se subieron documentos después de esta evaluación: puede no reflejarlos." : "",
    pendientes.length > 0 ? `Requisitos que no cumplen del todo:\n${pendientes.join("\n")}` : "Todos los requisitos evaluables cumplen.",
    evaluacion.riesgos.length > 0 ? `Riesgos:\n${evaluacion.riesgos.map(textoRiesgo).join("\n")}` : "",
    evaluacion.comentarioRevision ? `Comentario de la revisión: ${evaluacion.comentarioRevision}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function textoPresupuestoFase({ proyecto, presupuesto, idea }: ContextoFase): string {
  const fila = conEstadoVigente(presupuesto, new Date());
  const cabecera = "=== PRESUPUESTO Y CRONOGRAMA ===";
  if (!fila) return `${cabecera}\nNadie los ha armado todavía.`;
  const estado =
    fila.estado === "armando" ? "Hugo los está armando ahora." : fila.estado === "fallido" ? `El último armado falló: ${fila.error ?? "sin detalle"}.` : "";
  if (!fila.presupuesto) return [cabecera, estado || "Nadie los ha armado todavía."].join("\n");
  return [
    cabecera,
    estado,
    textoPresupuesto({
      presupuesto: fila.presupuesto,
      cronograma: fila.cronograma,
      opcion: proyecto.opcion,
      fase: proyecto.fase,
      costoEstimado: idea?.costoEstimado?.rango ?? null,
    }),
  ]
    .filter(Boolean)
    .join("\n");
}

/** El contexto de Estructuración: ficha, expediente, evaluación, presupuesto e índice de la biblioteca. */
export async function contextoEstructuracion(contexto: ContextoFase): Promise<string> {
  const { proyecto } = contexto;
  const indice = await obtenerIndice();
  return [
    textoFicha(proyecto),
    `Estado del proyecto: ${proyecto.estado}.`,
    textoListaExpediente(contexto.documentos),
    textoEvaluacion(contexto.evaluacion, evaluacionDesactualizada({ documentos: contexto.documentos, evaluacion: contexto.evaluacion ?? undefined })),
    textoPresupuestoFase(contexto),
    indiceParaPrompt(indice, { uso: "chat", modalidad: proyecto.modalidad, catalogo: catalogoDe(proyecto), linea: proyecto.lineaInversion }),
  ].join("\n\n");
}

/** Las herramientas de Estructuración: leer el expediente y los requisitos, y dejar lista la evaluación o el presupuesto. */
export function herramientasEstructuracion(contexto: ContextoFase, registro: ReturnType<typeof registroAccion>) {
  const proyectoId = contexto.proyecto.id;
  const resultados = contexto.evaluacion?.resultados ?? [];
  return {
    leerDocumentoExpediente: herramientaLeerDocumento(contexto.documentos),

    leerRequisitos: tool({
      description:
        "Trae el detalle de requisitos de la última evaluación: veredicto, justificación, documentos que lo soportan, acción requerida y las comprobaciones con su evidencia. " +
        "Pasa los códigos que necesitas (por ejemplo ['R-03', 'S-12']), o ninguno para los que no cumplen del todo.",
      inputSchema: z.object({ codigos: z.array(z.string()).max(20).optional() }),
      execute: async ({ codigos }) => {
        if (resultados.length === 0) return { error: "No hay una evaluación con resultados." };
        const pedidos = codigos?.length
          ? resultados.filter((r) => codigos.some((c) => c.trim().toLowerCase() === r.codigo.toLowerCase()))
          : resultados.filter((r) => r.veredicto === "parcial" || r.veredicto === "no_cumple");
        if (pedidos.length === 0) return { error: "Ninguno de esos códigos está en la evaluación." };
        return {
          requisitos: pedidos.map((r) => ({
            codigo: r.codigo,
            nombre: r.nombre,
            obligatorio: r.obligatorio,
            veredicto: VEREDICTO[r.veredicto],
            justificacion: r.justificacion,
            soportes: r.documentosSoporte,
            accion: r.accionRequerida,
            comprobaciones: r.comprobaciones.map((c) => ({ pregunta: c.pregunta, respuesta: c.respuesta, evidencia: c.evidencia })),
          })),
        };
      },
    }),

    evaluarExpediente: tool({
      description:
        "Deja lista la evaluación del expediente contra el catálogo de requisitos, que se lanza al terminar tu respuesta y tarda unos minutos. " +
        "Úsala solo si el equipo la pide o la confirma. Con `forzar` se repite aunque nada haya cambiado desde la anterior.",
      inputSchema: z.object({ forzar: z.boolean().optional() }),
      execute: async ({ forzar }) => {
        if (contexto.documentos.length === 0) return { error: "El expediente no tiene documentos: no hay nada que evaluar." };
        const motivo = await motivoParaNoEvaluar(proyectoId);
        if (motivo) return { error: motivo };
        if (!forzar) {
          const evaluadaEn = await evaluacionSinCambios(proyectoId);
          if (evaluadaEn) {
            return {
              error: `Nada de lo que lee el evaluador cambió desde la evaluación del ${evaluadaEn.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" })}: repetirla solo movería el resultado por azar. Si el equipo insiste, usa forzar.`,
            };
          }
        }
        return registro.anotar({ tipo: "evaluar", indicaciones: null, ...(forzar ? { forzar: true } : {}) });
      },
    }),

    armarPresupuesto: tool({
      description:
        "Deja listo el armado del presupuesto y el cronograma con el expediente y la idea aprobada, que se lanza al terminar tu respuesta y tarda unos minutos. " +
        "Lo que el equipo corrigió a mano se conserva. Úsala solo si el equipo lo pide o lo confirma.",
      inputSchema: z.object({}),
      execute: async () => {
        const motivo = await motivoParaNoArmar(proyectoId);
        if (motivo) return { error: motivo };
        if (conEstadoVigente(contexto.presupuesto, new Date())?.estado === "armando") return { error: "Hugo ya está armando el presupuesto." };
        return registro.anotar({ tipo: "armar_presupuesto", indicaciones: null });
      },
    }),
  };
}
