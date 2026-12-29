import type { EstadoFormulacion, EstadoProyecto } from "@/db/schema";
import { formulacionEnProceso, formulacionVencida } from "@/features/formulacion/domain/estados";
import type { VeredictoElegibilidad } from "@/features/elegibilidad/domain/elegibilidad";

/** En qué va una carpeta o lo que hay en ella: listo, en curso, por venir o con algo que atender. */
export type EstadoEscritorio = { estado: "hecho" | "actual" | "pendiente" | "alerta"; detalle: string };

const cuenta = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

const PRIORIDAD = ["alerta", "actual"] as const;

/**
 * El estado de una carpeta según lo que tiene adentro: primero lo que hay que
 * atender, luego lo que está en curso. Entre dos iguales manda la que va antes.
 * Si nada de eso, lo que dice la pieza principal: una idea aprobada se ve aprobada.
 */
export function estadoDeCarpeta(piezas: readonly EstadoEscritorio[], principal: EstadoEscritorio | undefined = piezas[0]): EstadoEscritorio {
  for (const estado of PRIORIDAD) {
    const pieza = piezas.find((p) => p.estado === estado);
    if (pieza) return pieza;
  }
  return principal ?? { estado: "pendiente", detalle: "Sin contenido" };
}

export function estadoAlcance({ pendientes, activos, atrasados }: { pendientes: number; activos: number; atrasados: number }): EstadoEscritorio {
  if (pendientes > 0) return { estado: "alerta", detalle: cuenta(pendientes, "cambio por confirmar", "cambios por confirmar") };
  if (atrasados > 0) return { estado: "alerta", detalle: cuenta(atrasados, "cosa por revisar tras el cambio", "cosas por revisar tras el cambio") };
  if (activos > 0) return { estado: "hecho", detalle: cuenta(activos, "sede o activo", "sedes o activos") };
  return { estado: "pendiente", detalle: "Sin definir" };
}

/** Lo que parecía al día se hizo con el alcance anterior. Si ya pedía algo, eso va primero. */
export const conAlcanceNuevo = (e: EstadoEscritorio, atrasada: boolean): EstadoEscritorio =>
  atrasada && e.estado === "hecho" ? { estado: "alerta", detalle: "Cambió el alcance" } : e;

const ELEGIBILIDAD: Record<VeredictoElegibilidad, EstadoEscritorio> = {
  cumple: { estado: "hecho", detalle: "Elegible en el régimen" },
  por_confirmar: { estado: "alerta", detalle: "Falta sustentar la elegibilidad" },
  no_cumple: { estado: "alerta", detalle: "No es elegible así" },
  sin_datos: { estado: "pendiente", detalle: "Elegibilidad sin decidir" },
};

export const estadoElegibilidad = (veredicto: VeredictoElegibilidad) => ELEGIBILIDAD[veredicto];

export function estadoModelo(m: {
  /** En Ideación el modelo se puede ver, pero todavía no se corrige: sus observaciones no piden nada. */
  enIdeacion: boolean;
  armado: boolean;
  hayFuentes: boolean;
  desactualizado: boolean;
  observacionesAltas: number;
  pendientes: number;
}): EstadoEscritorio {
  if (m.enIdeacion) return { estado: "pendiente", detalle: m.armado ? "Se revisa en Estructuración" : "Se arma al aprobar la idea" };
  if (!m.armado) return m.hayFuentes ? { estado: "actual", detalle: "Listo para armar" } : { estado: "pendiente", detalle: "Se arma al aprobar la idea" };
  if (m.observacionesAltas > 0) return { estado: "alerta", detalle: cuenta(m.observacionesAltas, "observación grave", "observaciones graves") };
  if (m.desactualizado) return { estado: "alerta", detalle: "Cambió una de sus fuentes" };
  if (m.pendientes > 0) return { estado: "actual", detalle: cuenta(m.pendientes, "dato por respaldar", "datos por respaldar") };
  return { estado: "hecho", detalle: "Al día" };
}

/**
 * Los árboles se leen desde que el modelo está armado, también en Ideación. Lo
 * que les falta se cuenta ahí mismo como algo en curso, no como alerta: la
 * alerta la da Identificación, que es donde se revisa.
 */
export function estadoArboles(m: { enIdeacion: boolean; armado: boolean; hayFuentes: boolean; desactualizado: boolean; incompletos: boolean }): EstadoEscritorio {
  if (!m.armado) return estadoModelo({ ...m, observacionesAltas: 0, pendientes: 0 });
  if (m.desactualizado && !m.enIdeacion) return { estado: "alerta", detalle: "Cambió una de sus fuentes" };
  if (m.incompletos) return { estado: "actual", detalle: "Árboles por completar" };
  return { estado: "hecho", detalle: m.enIdeacion ? "Árboles listos para ver" : "Al día" };
}

export function estadoEvaluacion(faltan: number): EstadoEscritorio {
  if (faltan > 0) return { estado: "actual", detalle: cuenta(faltan, "dato por definir", "datos por definir") };
  return { estado: "hecho", detalle: "Calculada" };
}

export function estadoProgramacion({ cuadra, pendientes }: { cuadra: boolean; pendientes: number }): EstadoEscritorio {
  if (!cuadra) return { estado: "alerta", detalle: "Las fuentes no suman el total" };
  if (pendientes > 0) return { estado: "actual", detalle: cuenta(pendientes, "dato por respaldar", "datos por respaldar") };
  return { estado: "hecho", detalle: "Al día" };
}

export function estadoCertificados(p: {
  /** La modalidad no tiene paquete propio. */
  sinPaquete: boolean;
  enProceso: boolean;
  desactualizado: boolean;
  vigentes: readonly { estado: string }[];
}): EstadoEscritorio {
  if (p.enProceso) return { estado: "actual", detalle: "Hugo está trabajando en ellos" };
  if (p.vigentes.length === 0) return { estado: "pendiente", detalle: p.sinPaquete ? "Sin paquete para esta modalidad" : "Sin redactar" };
  const fallidos = p.vigentes.filter((c) => c.estado === "fallido").length;
  if (fallidos > 0) return { estado: "alerta", detalle: cuenta(fallidos, "no se pudo redactar", "no se pudieron redactar") };
  if (p.desactualizado) return { estado: "alerta", detalle: "Cambiaron sus fuentes" };
  const listos = p.vigentes.filter((c) => c.estado === "listo").length;
  return { estado: listos === p.vigentes.length ? "hecho" : "actual", detalle: `${listos} de ${p.vigentes.length} redactados` };
}

export function estadoDocumento(f: { estado: EstadoFormulacion; updatedAt: Date } | null | undefined, ahora = new Date()): EstadoEscritorio {
  if (!f) return { estado: "actual", detalle: "Listo para redactar" };
  if (formulacionVencida(f, ahora)) return { estado: "alerta", detalle: "Sin avance, intenta de nuevo" };
  if (formulacionEnProceso(f.estado)) return { estado: "actual", detalle: "Hugo está trabajando en él" };
  if (f.estado === "fallida") return { estado: "alerta", detalle: "No terminó, vuelve a redactarlo" };
  if (f.estado === "rechazada") return { estado: "alerta", detalle: "Ajustes solicitados" };
  if (f.estado === "aprobada") return { estado: "hecho", detalle: "Aprobado" };
  return { estado: "actual", detalle: "Espera tu revisión" };
}

export function estadoControles(estado: EstadoProyecto, bloqueos: number): EstadoEscritorio {
  if (estado !== "en_formulacion") return { estado: "hecho", detalle: estado === "listo" ? "Listo para radicar" : "Radicado" };
  if (bloqueos > 0) return { estado: "actual", detalle: bloqueos === 1 ? "Falta 1 control" : `Faltan ${bloqueos} controles` };
  return { estado: "actual", detalle: "Puedes declararlo listo" };
}

export function estadoObservaciones(observaciones: readonly { respondidaEn: Date | null }[]): EstadoEscritorio {
  if (observaciones.length === 0) return { estado: "pendiente", detalle: "Sin observaciones" };
  const abiertas = observaciones.filter((o) => !o.respondidaEn).length;
  if (abiertas > 0) return { estado: "alerta", detalle: cuenta(abiertas, "sin responder", "sin responder") };
  return { estado: "hecho", detalle: "Todas respondidas" };
}
