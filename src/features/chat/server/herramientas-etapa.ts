import "server-only";
import { tool } from "ai";
import { z } from "zod";
import {
  ACCIONES_ETAPA,
  ETIQUETA_ACCION_ETAPA,
  llevaIndicacionesAccion,
  type AccionEtapa,
  type EstadoEtapaChat,
  type PropuestaAccionEtapa,
} from "../acciones-etapa";

/**
 * Normaliza la acción sugerida por el modelo contra el estado real del proyecto
 * para que el botón lleve al control exacto disponible en la etapa.
 */
export function normalizarPropuestaEtapa(
  entrada: {
    accion: AccionEtapa;
    titulo: string;
    resumen: string;
    indicaciones?: string | null;
  },
  estado: EstadoEtapaChat,
): PropuestaAccionEtapa {
  let accion = entrada.accion;
  let titulo = entrada.titulo.trim();
  let resumen = entrada.resumen.trim();
  const indicaciones = entrada.indicaciones?.trim() ? entrada.indicaciones.trim() : null;

  if (estado.estadoProyecto === "ideacion") {
    if (accion === "llenar_formatos" && estado.estadoIdeacion === "esperando_revision") {
      accion = "aprobar_ideacion";
      titulo = "Aprobar idea para generar formatos";
      resumen = "Al aprobar la idea en el Agente ideador, Hugo llena automáticamente los formatos ART del expediente.";
    } else if (accion === "llenar_formatos" && estado.estadoIdeacion !== "aprobada") {
      accion = "idear";
      titulo = "Generar la idea antes de los formatos";
      resumen = "Primero genera el perfil MGA en el Agente ideador. Al aprobarlo se generan los formatos ART.";
    } else if (accion === "idear" && estado.estadoIdeacion === "esperando_revision" && indicaciones) {
      accion = "ajustar_ideacion";
    } else if (
      accion === "ajustar_ideacion" &&
      estado.estadoIdeacion !== "esperando_revision" &&
      estado.estadoIdeacion !== "rechazada"
    ) {
      accion = "idear";
    }
  } else if (estado.estadoProyecto === "en_formulacion") {
    if (accion === "redactar_formulacion" && estado.estadoFormulacion === "esperando_revision" && indicaciones) {
      accion = "ajustar_formulacion";
    } else if (
      accion === "ajustar_formulacion" &&
      estado.estadoFormulacion !== "esperando_revision" &&
      estado.estadoFormulacion !== "rechazada"
    ) {
      accion = "redactar_formulacion";
    }
  }

  return {
    accion,
    titulo,
    resumen,
    indicaciones: llevaIndicacionesAccion(accion) ? indicaciones : null,
    etiquetaBoton: ETIQUETA_ACCION_ETAPA[accion],
    llevaIndicaciones: llevaIndicacionesAccion(accion) && Boolean(indicaciones),
  };
}

/**
 * Herramienta puente del chat: no muta el proyecto ni dispara flujos de fondo;
 * entrega una tarjeta de acción para que la persona pase al agente de la etapa
 * con las indicaciones listas.
 */
export function herramientasEtapa(estado: EstadoEtapaChat) {
  return {
    proponerAccionEtapa: tool({
      description:
        "Prepara una tarjeta de acción directa hacia el agente de la etapa actual cuando la persona pide generar, mejorar o cambiar la ideación, aprobarla, crear formatos ART (Word/Excel), evaluar el expediente o redactar/ajustar el documento técnico. " +
        "No ejecuta cambios por sí sola; lleva al usuario al agente correspondiente con las indicaciones prellenadas para que las revise y confirme.",
      inputSchema: z.object({
        accion: z
          .enum(ACCIONES_ETAPA)
          .describe(
            "Usa 'idear' para iniciar o volver a idear, 'ajustar_ideacion' si la ideación espera revisión y piden cambios, 'aprobar_ideacion' si piden formatos/documentos y la idea espera revisión, 'llenar_formatos' si la idea ya está aprobada, 'evaluar_expediente' en estructuración, 'redactar_formulacion' o 'ajustar_formulacion' en formulación.",
          ),
        titulo: z.string().min(3).max(90).describe("Título corto de la acción para mostrar en la tarjeta."),
        resumen: z
          .string()
          .min(5)
          .max(240)
          .describe("Explicación breve (1 o 2 frases) de qué hará el agente de la etapa al confirmar."),
        indicaciones: z
          .string()
          .max(2500)
          .optional()
          .describe("Texto concreto de indicaciones o ajustes listo para copiar al agente de la etapa, redactado en español claro."),
      }),
      execute: async (entrada) => normalizarPropuestaEtapa(entrada, estado),
    }),
  };
}
