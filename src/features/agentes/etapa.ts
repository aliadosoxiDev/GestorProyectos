import type { EstadoEvaluacion, EstadoFormulacion, EstadoIdeacion, OpcionHilo } from "@/db/schema";
import { evaluacionEnProceso } from "@/features/evaluaciones/domain/estados";
import { cumplimientoDe } from "@/features/evaluaciones/domain/pasos";
import type { VeredictoEnEtapa } from "@/features/evaluaciones/domain/exigencia";
import {
  dictamenFavorable,
  dictamenVigente,
  formulacionEnProceso,
  formulacionVencida,
  PASOS_EN_PROCESO,
  PASOS_FORMULACION,
  PEDIDO_OBSERVACIONES_DOCUMENTO,
} from "@/features/formulacion/domain/estados";
import { PEDIDO_ESTIMADOS } from "@/features/presupuesto/domain/estimados";

/** Por qué no se puede aprobar todavía, a la vista bajo el botón, y lo que se le pide a Hugo para resolverlo. */
export type BloqueoRevision = { motivo: string; pedido: string };

/** Lo que la persona decide desde el panel del agente: aprobar la evaluación o el documento. */
export type RevisionEtapa =
  | { tipo: "idea"; id: string; resumen: string; bloqueo: null }
  | {
      tipo: "evaluacion";
      id: string;
      resumen: string;
      /** Por qué todavía no se puede aprobar (rechazar sí), o null. */
      bloqueo: BloqueoRevision | null;
    }
  | {
      tipo: "formulacion";
      id: string;
      edicion: number;
      resumen: string;
      /** Por qué no se puede aprobar (pedir ajustes en el hilo sí), o null. */
      bloqueo: BloqueoRevision | null;
    };

/**
 * El estado de la etapa en una línea, sobre el compositor del hilo: lo que
 * corre ahora, lo que espera una decisión y los atajos para empezar a hablar.
 */
export type ResumenEtapa = {
  texto: string | null;
  /** Una corrida está en marcha: la línea se anima y la página se refresca. */
  trabajando: boolean;
  revision: RevisionEtapa | null;
  /** Mensajes listos para mandarle a Hugo con un clic al empezar un hilo. */
  atajos: OpcionHilo[];
};

const atajo = (etiqueta: string, mensaje = etiqueta): OpcionHilo => ({ etiqueta, mensaje });

/** En Ideación lo que corre se ve en el hilo. Encima del compositor solo va la decisión sobre la idea en revisión. */
export function resumenIdeacion(ultima: { id: string; estado: EstadoIdeacion } | undefined): ResumenEtapa {
  const revision: RevisionEtapa | null =
    ultima?.estado === "esperando_revision" ? { tipo: "idea", id: ultima.id, resumen: "La idea espera tu revisión.", bloqueo: null } : null;
  return { texto: null, trabajando: false, revision, atajos: [] };
}

export function resumenEstructuracion({
  evaluacion,
  presupuesto,
  tieneDocumentos,
  desactualizada,
  editable,
  corregidos = 0,
  estimadas = 0,
}: {
  evaluacion: { id: string; estado: EstadoEvaluacion; resultados: readonly { veredicto: VeredictoEnEtapa }[]; riesgos: readonly unknown[] } | undefined;
  /** Estado vigente del presupuesto (ver `conEstadoVigente`), o null si nadie lo ha armado. */
  presupuesto: "pendiente" | "armando" | "listo" | "fallido" | null;
  tieneDocumentos: boolean;
  desactualizada: boolean;
  editable: boolean;
  /** Requisitos de esta evaluación que se corrigieron desde un chat, con Hugo o con Claude, y nadie deshizo. */
  corregidos?: number;
  /** Cifras del presupuesto que Hugo estimó y el equipo no ha confirmado. */
  estimadas?: number;
}): ResumenEtapa {
  const evaluando = Boolean(evaluacion && evaluacionEnProceso(evaluacion.estado));
  const armando = presupuesto === "armando";
  const corriendo = [evaluando && "evaluando el expediente contra los requisitos", armando && "armando el presupuesto y el cronograma"].filter(Boolean);

  let texto: string | null = null;
  let revision: RevisionEtapa | null = null;
  if (corriendo.length > 0) {
    texto = `Hugo está ${corriendo.join(" y ")}.`;
  } else if (evaluacion?.estado === "esperando_revision") {
    const { cumplen, evaluables } = cumplimientoDe(evaluacion.resultados);
    const riesgos = evaluacion.riesgos.length;
    const resumen = `${cumplen} de ${evaluables} requisitos cumplen${riesgos > 0 ? `, con ${riesgos} ${riesgos === 1 ? "riesgo" : "riesgos"}` : ""}.${
      corregidos > 0 ? ` ${corregidos === 1 ? "Un requisito se corrigió" : `${corregidos} requisitos se corrigieron`} desde el chat.` : ""
    }`;
    const bloqueo =
      estimadas > 0
        ? {
            motivo: `El presupuesto tiene ${estimadas === 1 ? "una cifra estimada" : `${estimadas} cifras estimadas`} por Hugo sin confirmar. Confírmalas en la tabla antes de aprobar.`,
            pedido: PEDIDO_ESTIMADOS,
          }
        : null;
    if (editable) revision = { tipo: "evaluacion", id: evaluacion.id, resumen, bloqueo };
    // Con el botón de aprobar a la vista, el bloqueo va en su línea, bajo el botón.
    texto = [resumen, desactualizada && "Subiste documentos después de esta evaluación.", !revision && bloqueo?.motivo].filter(Boolean).join(" ");
  } else if (evaluacion?.estado === "aprobada") {
    texto = "Evaluación aprobada. El proyecto pasó a formulación.";
  } else if (evaluacion?.estado === "fallida") {
    texto = "La última evaluación falló.";
  } else if (desactualizada) {
    texto = "Subiste documentos después de la última evaluación.";
  }

  const atajos = !editable
    ? []
    : !tieneDocumentos
      ? [atajo("¿Qué documentos subo?", "¿Qué documentos debo subir al expediente para esta modalidad, opción y fase?")]
      : [
          ...(presupuesto === null || presupuesto === "pendiente" || presupuesto === "fallido" ? [atajo("Arma el presupuesto", "Arma el presupuesto y el cronograma con el expediente.")] : []),
          ...(!evaluacion || desactualizada || evaluacion.estado === "fallida" ? [atajo("Evalúa el expediente", "Evalúa el expediente contra los requisitos.")] : []),
          ...(evaluacion?.estado === "esperando_revision"
            ? [atajo("¿Qué falta?", "¿Qué falta para que todos los requisitos cumplan y quién debe conseguirlo?"), atajo("Resume los riesgos")]
            : []),
        ];

  return { texto, trabajando: evaluando || armando, revision, atajos: atajos.slice(0, 3) };
}

export function resumenFormulacion({
  formulacion,
  editable,
  cambiados = 0,
}: {
  formulacion:
    | {
        id: string;
        estado: EstadoFormulacion;
        updatedAt: Date;
        rondas: number;
        validacion: { pasa: boolean; edicion?: number } | null;
        edicionesDocumento: number;
        pdfDeEdicion: number;
        errorPdf: string | null;
      }
    | undefined;
  editable: boolean;
  /** Capítulos de esta formulación que Hugo cambió desde el hilo y nadie deshizo. */
  cambiados?: number;
}): ResumenEtapa {
  if (!formulacion) {
    return {
      texto: null,
      trabajando: false,
      revision: null,
      atajos: editable
        ? [atajo("Redacta el documento", "Redacta el documento técnico."), atajo("¿Qué datos te faltan?", "Antes de redactar, ¿qué datos te faltan en el expediente para el documento técnico?")]
        : [],
    };
  }
  if (formulacionVencida(formulacion)) {
    return {
      texto: "La redacción dejó de avanzar hace más de una hora.",
      trabajando: false,
      revision: null,
      atajos: editable ? [atajo("Vuelve a redactar", "Vuelve a redactar el documento técnico.")] : [],
    };
  }
  if (formulacionEnProceso(formulacion.estado)) {
    const paso = PASOS_FORMULACION.find((p) => p === formulacion.estado);
    const base = paso ? PASOS_EN_PROCESO[paso] : "Hugo prepara la redacción";
    return {
      texto: `${base}${formulacion.rondas > 1 ? ". El validador devolvió la primera versión y Hugo corrige los capítulos observados" : ""}.`,
      trabajando: true,
      revision: null,
      atajos: [],
    };
  }
  switch (formulacion.estado) {
    case "esperando_revision": {
      const vigente = dictamenVigente(formulacion);
      const pdfAtrasado = formulacion.pdfDeEdicion !== formulacion.edicionesDocumento;
      if (!vigente || pdfAtrasado) {
        const pendiente = pdfAtrasado
          ? vigente ? "El PDF se está volviendo a armar con los cambios." : "Hugo está validando los cambios antes de armar el PDF."
          : "Falta validar esta edición. Solicita la validación desde el documento.";
        return {
          texto: formulacion.errorPdf ? `${formulacion.errorPdf} Reintenta desde el documento.` : pendiente,
          trabajando: pdfAtrasado && !formulacion.errorPdf,
          revision: null,
          atajos: [],
        };
      }
      const resumen = `${formulacion.validacion?.pasa ? "El validador dio el documento por bueno." : "El validador dejó observaciones graves."}${
        cambiados > 0 ? ` Hugo cambió ${cambiados} ${cambiados === 1 ? "capítulo" : "capítulos"} desde el chat.` : ""
      }`;
      return {
        texto: `${resumen} Revisa la edición ${formulacion.pdfDeEdicion + 1} del PDF en la carpeta Documento técnico.`,
        trabajando: false,
        revision: editable
          ? {
              tipo: "formulacion",
              id: formulacion.id,
              edicion: formulacion.pdfDeEdicion,
              resumen,
              bloqueo: dictamenFavorable(formulacion)
                ? null
                : { motivo: "Con observaciones graves del validador no se aprueba. Pide los ajustes a Hugo en el chat.", pedido: PEDIDO_OBSERVACIONES_DOCUMENTO },
            }
          : null,
        atajos: editable
          ? [atajo("Resume las observaciones", "Resume las observaciones del validador y cómo las resolverías."), atajo("¿Qué quedó por confirmar?", "¿Qué datos quedaron por confirmar y quién los tiene?")]
          : [],
      };
    }
    case "aprobada":
      return {
        texto: "Documento técnico aprobado. Declara el proyecto listo para radicar cuando pase los controles de radicación.",
        trabajando: false,
        revision: null,
        atajos: [],
      };
    case "fallida":
      return {
        texto: "La última redacción falló.",
        trabajando: false,
        revision: null,
        atajos: editable ? [atajo("Vuelve a redactar", "Vuelve a redactar el documento técnico.")] : [],
      };
    default:
      return { texto: null, trabajando: false, revision: null, atajos: [] };
  }
}
