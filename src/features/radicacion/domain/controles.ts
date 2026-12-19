import type { Cronograma, EstadoEvaluacion, EstadoFormulacion, FaseProyecto, FilaPresupuesto, OpcionVinculacion, Presupuesto } from "@/db/schema";
import { dictamenFavorable, dictamenVigente, formulacionEnProceso, PEDIDO_OBSERVACIONES_DOCUMENTO } from "@/features/formulacion/domain/estados";
import { alertasPresupuesto } from "@/features/presupuesto/domain/alertas";
import { PEDIDO_ESTIMADOS } from "@/features/presupuesto/domain/estimados";

/**
 * Lo que se comprueba antes de declarar un proyecto listo para radicar. Lo
 * decide el código con lo que ya está guardado: ningún control llama al
 * modelo. Cada fase del plan del modelo MGA suma controles
 * (`docs/planes/2026-12-modelo-central-mga.md`, Control de radicación).
 */

export type CodigoControl = "documento_tecnico" | "requisitos" | "presupuesto";

export type ControlRadicacion = {
  codigo: CodigoControl;
  titulo: string;
  cumple: boolean;
  /** Qué falta, dicho para el equipo, o cómo quedó si cumple. */
  detalle: string;
  /** Si no cumple: quién lo resuelve y con qué (la herramienta de Hugo o el botón de la persona). */
  resuelve?: string;
  /** Si no cumple y Hugo puede ayudar: lo que se le pide en el hilo con **Pedirle a Hugo**. */
  pedido?: string;
};

type Falta = Omit<ControlRadicacion, "codigo" | "titulo" | "cumple">;

export type InsumosRadicacion = {
  proyecto: { opcion: OpcionVinculacion | null; fase: FaseProyecto | null };
  /** La formulación más reciente, o null si nunca se redactó. */
  formulacion: {
    estado: EstadoFormulacion;
    edicionesDocumento: number;
    pdfDeEdicion: number;
    validacion: { edicion?: number; pasa: boolean } | null;
  } | null;
  /** La evaluación más reciente, con los requisitos obligatorios que no cumplen. Null si no hay. */
  evaluacion: { estado: EstadoEvaluacion; obligatoriosIncumplidos: string[] } | null;
  /** La fila del presupuesto, o null si nadie lo ha armado. */
  presupuesto: { estado: FilaPresupuesto["estado"]; presupuesto: Presupuesto | null; cronograma: Cronograma | null } | null;
  /** `costoEstimado.rango` de la idea aprobada. */
  costoEstimado: string | null;
};

export type RevisionRadicacion = { controles: ControlRadicacion[]; bloqueos: ControlRadicacion[] };

/** Los controles y los que bloquean. Sin bloqueos, una persona puede declararlo listo. */
export function revisarRadicacion(insumos: InsumosRadicacion): RevisionRadicacion {
  const controles = [controlDocumento(insumos), controlRequisitos(insumos), controlPresupuesto(insumos)];
  return { controles, bloqueos: controles.filter((c) => !c.cumple) };
}

/** Motivo para no declararlo listo, en una línea, o null si pasa todos los controles. */
export function motivoParaNoDeclararListo({ bloqueos }: RevisionRadicacion): string | null {
  if (bloqueos.length === 0) return null;
  return `No pasa ${bloqueos.length === 1 ? "un control" : `${bloqueos.length} controles`} de radicación. ${bloqueos.map((b) => b.detalle).join(" ")}`;
}

function controlDocumento({ formulacion }: InsumosRadicacion): ControlRadicacion {
  const titulo = "Documento técnico aprobado con dictamen favorable";
  const no = (falta: Falta): ControlRadicacion => ({ codigo: "documento_tecnico", titulo, cumple: false, ...falta });
  if (!formulacion) {
    return no({ detalle: "Hugo no ha redactado el documento técnico.", resuelve: "Hugo en Formulación, con redactarDocumento.", pedido: "Redacta el documento técnico." });
  }
  if (formulacionEnProceso(formulacion.estado)) return no({ detalle: "Hugo está redactando o validando el documento técnico.", resuelve: "Esperar a que termine." });
  if (formulacion.estado === "fallida") {
    return no({ detalle: "La última redacción del documento técnico falló.", resuelve: "Hugo en Formulación, con redactarDocumento.", pedido: "Vuelve a redactar el documento técnico." });
  }
  // El dictamen se revisa aparte de la aprobación: los documentos aprobados antes de exigirlo pudieron pasar sin él.
  if (!dictamenVigente(formulacion) || formulacion.pdfDeEdicion !== formulacion.edicionesDocumento) {
    return no({
      detalle: "El documento técnico vigente no tiene dictamen ni PDF de su última edición.",
      resuelve: "Una persona solicita la validación desde el documento técnico.",
    });
  }
  if (!dictamenFavorable(formulacion)) {
    return no({
      detalle: "El validador dejó observaciones graves en el documento técnico.",
      resuelve: "Hugo en Formulación, con editarCapitulo en los capítulos observados.",
      pedido: PEDIDO_OBSERVACIONES_DOCUMENTO,
    });
  }
  if (formulacion.estado !== "aprobada") {
    return no({ detalle: "Falta que una persona apruebe el documento técnico.", resuelve: "Una persona, con Aprobar documento en el hilo de Formulación." });
  }
  return { codigo: "documento_tecnico", titulo, cumple: true, detalle: "Aprobado, con el dictamen favorable de su última edición." };
}

function controlRequisitos({ evaluacion }: InsumosRadicacion): ControlRadicacion {
  const titulo = "Revisión de requisitos aprobada sin obligatorios incumplidos";
  const no = (falta: Falta): ControlRadicacion => ({ codigo: "requisitos", titulo, cumple: false, ...falta });
  if (!evaluacion) {
    return no({
      detalle: "El expediente no tiene una revisión de requisitos.",
      resuelve: "Hugo en Estructuración, con evaluarExpediente.",
      pedido: "Evalúa el expediente contra los requisitos.",
    });
  }
  if (evaluacion.estado === "pendiente" || evaluacion.estado === "en_curso") {
    return no({ detalle: "Hugo está evaluando el expediente contra los requisitos.", resuelve: "Esperar a que termine." });
  }
  if (evaluacion.estado === "fallida") {
    return no({
      detalle: "La última revisión de requisitos falló.",
      resuelve: "Hugo en Estructuración, con evaluarExpediente.",
      pedido: "Vuelve a evaluar el expediente contra los requisitos.",
    });
  }
  if (evaluacion.estado === "rechazada") {
    return no({
      detalle: "La última revisión de requisitos se rechazó. Hay que ajustar el expediente y volver a evaluarlo.",
      resuelve: "El equipo ajusta el expediente y Hugo vuelve a evaluarlo en Estructuración, con evaluarExpediente.",
      pedido: "¿Qué debo ajustar en el expediente antes de volver a evaluarlo?",
    });
  }
  const n = evaluacion.obligatoriosIncumplidos.length;
  if (n > 0) {
    const lista = evaluacion.obligatoriosIncumplidos.slice(0, 3).join(", ");
    return no({
      detalle: `${n === 1 ? "Un requisito obligatorio no cumple" : `${n} requisitos obligatorios no cumplen`}: ${lista}${n > 3 ? " y otros" : ""}.`,
      resuelve: "El equipo sube los soportes que faltan. Si el evaluador leyó mal uno, Hugo lo corrige en Estructuración con corregirRequisito.",
      pedido: `¿Qué falta para que ${n === 1 ? "cumpla el requisito obligatorio" : "cumplan los requisitos obligatorios"} ${lista}${n > 3 ? " y los demás" : ""}, y quién debe conseguirlo?`,
    });
  }
  if (evaluacion.estado !== "aprobada") {
    return no({ detalle: "La última revisión de requisitos no está aprobada.", resuelve: "Una persona, con Aprobar en el hilo de Estructuración." });
  }
  return { codigo: "requisitos", titulo, cumple: true, detalle: "Aprobada, y todos los obligatorios cumplen o no aplican." };
}

function controlPresupuesto({ presupuesto: fila, proyecto, costoEstimado }: InsumosRadicacion): ControlRadicacion {
  const titulo = "Presupuesto y cronograma sin pendientes graves";
  const no = (falta: Falta): ControlRadicacion => ({ codigo: "presupuesto", titulo, cumple: false, ...falta });
  if (fila?.estado === "armando") return no({ detalle: "Hugo está armando el presupuesto.", resuelve: "Esperar a que termine." });
  if (!fila?.presupuesto) {
    return no({
      detalle: "El proyecto no tiene presupuesto.",
      resuelve: "Hugo en Estructuración, con armarPresupuesto.",
      pedido: "Arma el presupuesto y el cronograma con el expediente.",
    });
  }
  const altas = alertasPresupuesto({
    presupuesto: fila.presupuesto,
    cronograma: fila.cronograma,
    opcion: proyecto.opcion,
    fase: proyecto.fase,
    costoEstimado,
  }).filter((a) => a.severidad === "alta");
  if (altas.length > 0) {
    const n = altas.length;
    const soloEstimados = altas.every((a) => a.codigo === "cifras_estimadas");
    return no({
      detalle: `El presupuesto tiene ${n === 1 ? "un pendiente grave" : `${n} pendientes graves`}. ${altas[0].mensaje}${n > 1 ? " Revisa los demás en el presupuesto." : ""}`,
      resuelve: soloEstimados
        ? "Una persona confirma o cambia en la tabla del presupuesto las cifras que estimó Hugo."
        : "El equipo corrige las cifras en la tabla del presupuesto. Hugo en Estructuración explica cada pendiente y llena los vacíos con estimarCifras si el equipo se lo pide.",
      pedido: soloEstimados
        ? PEDIDO_ESTIMADOS
        : "Explícame los pendientes graves del presupuesto y cómo resolver cada uno.",
    });
  }
  return { codigo: "presupuesto", titulo, cumple: true, detalle: "Sin cifras faltantes ni reglas de los anexos incumplidas." };
}
