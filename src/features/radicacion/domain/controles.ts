import type { Cronograma, EstadoEvaluacion, EstadoFormulacion, FaseProyecto, FilaPresupuesto, OpcionVinculacion, Presupuesto } from "@/db/schema";
import { dictamenFavorable, dictamenVigente } from "@/features/formulacion/domain/estados";
import { alertasPresupuesto } from "@/features/presupuesto/domain/alertas";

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
};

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
  const no = (detalle: string): ControlRadicacion => ({ codigo: "documento_tecnico", titulo, cumple: false, detalle });
  if (!formulacion) return no("Hugo no ha redactado el documento técnico.");
  // El dictamen se revisa aparte de la aprobación: los documentos aprobados antes de exigirlo pudieron pasar sin él.
  if (!dictamenVigente(formulacion) || formulacion.pdfDeEdicion !== formulacion.edicionesDocumento) {
    return no("El documento técnico vigente no tiene dictamen ni PDF de su última edición.");
  }
  if (!dictamenFavorable(formulacion)) return no("El validador dejó observaciones graves en el documento técnico.");
  if (formulacion.estado !== "aprobada") return no("Falta que una persona apruebe el documento técnico.");
  return { codigo: "documento_tecnico", titulo, cumple: true, detalle: "Aprobado, con el dictamen favorable de su última edición." };
}

function controlRequisitos({ evaluacion }: InsumosRadicacion): ControlRadicacion {
  const titulo = "Revisión de requisitos aprobada sin obligatorios incumplidos";
  const no = (detalle: string): ControlRadicacion => ({ codigo: "requisitos", titulo, cumple: false, detalle });
  if (!evaluacion) return no("El expediente no tiene una revisión de requisitos.");
  if (evaluacion.estado !== "aprobada") return no("La última revisión de requisitos no está aprobada.");
  const n = evaluacion.obligatoriosIncumplidos.length;
  if (n > 0) {
    const lista = evaluacion.obligatoriosIncumplidos.slice(0, 3).join(", ");
    return no(`${n === 1 ? "Un requisito obligatorio no cumple" : `${n} requisitos obligatorios no cumplen`}: ${lista}${n > 3 ? " y otros" : ""}.`);
  }
  return { codigo: "requisitos", titulo, cumple: true, detalle: "Aprobada, y todos los obligatorios cumplen o no aplican." };
}

function controlPresupuesto({ presupuesto: fila, proyecto, costoEstimado }: InsumosRadicacion): ControlRadicacion {
  const titulo = "Presupuesto y cronograma sin pendientes graves";
  const no = (detalle: string): ControlRadicacion => ({ codigo: "presupuesto", titulo, cumple: false, detalle });
  if (fila?.estado === "armando") return no("Hugo está armando el presupuesto.");
  if (!fila?.presupuesto) return no("El proyecto no tiene presupuesto.");
  const altas = alertasPresupuesto({
    presupuesto: fila.presupuesto,
    cronograma: fila.cronograma,
    opcion: proyecto.opcion,
    fase: proyecto.fase,
    costoEstimado,
  }).filter((a) => a.severidad === "alta");
  if (altas.length > 0) {
    const n = altas.length;
    return no(`El presupuesto tiene ${n === 1 ? "un pendiente grave" : `${n} pendientes graves`}. ${altas[0].mensaje}${n > 1 ? " Revisa los demás en el presupuesto." : ""}`);
  }
  return { codigo: "presupuesto", titulo, cumple: true, detalle: "Sin cifras faltantes ni reglas de los anexos incumplidas." };
}
