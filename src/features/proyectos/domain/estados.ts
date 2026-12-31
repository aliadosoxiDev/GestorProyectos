import type { EstadoProyecto } from "@/db/schema";

/**
 * Nombre visible de cada estado. Dentro de una columna con varios estados es
 * el que lleva la tarjeta para saber en qué parte de la etapa va.
 */
const TITULOS: Record<EstadoProyecto, string> = {
  ideacion: "Ideación",
  expediente: "Expediente",
  en_evaluacion: "Evaluando",
  en_revision: "Revisión humana",
  en_formulacion: "Formulación",
  listo: "Listo para radicar",
  radicado: "Radicado",
  aprobado: "Aprobado",
  rechazado: "Rechazado",
};

/** Todos los estados. `TITULOS` es un Record: el compilador avisa si falta uno nuevo. */
export const ESTADOS = Object.keys(TITULOS) as EstadoProyecto[];

export type ColumnaTablero = {
  id: string;
  titulo: string;
  /** Estados que caben en la columna, en el orden en que avanza la etapa. */
  estados: readonly EstadoProyecto[];
  /**
   * Etapas en que el proyecto ya salió de las manos de Hugo. Comparten la última
   * columna del tablero y cada una muestra de entrada solo unas pocas tarjetas,
   * para que las siete cuentas quepan a la vista.
   */
  cierre?: { deEntrada: number };
};

/**
 * Columnas del tablero, en el orden del ciclo de vida acordado con Aliados Oxi:
 * ideación (se arma la idea desde cero), estructuración (se reúne el
 * expediente, lo evalúa el agente y lo aprueba una persona), formulación
 * (documento técnico y MGA) y radicación.
 */
export const COLUMNAS: readonly ColumnaTablero[] = [
  { id: "ideacion", titulo: "Ideación", estados: ["ideacion"] },
  { id: "estructuracion", titulo: "Estructuración", estados: ["expediente", "en_evaluacion", "en_revision"] },
  { id: "formulacion", titulo: "Formulación", estados: ["en_formulacion"] },
  { id: "listo", titulo: "Listo para radicar", estados: ["listo"], cierre: { deEntrada: 2 } },
  { id: "radicado", titulo: "Radicado", estados: ["radicado"], cierre: { deEntrada: 2 } },
  { id: "aprobado", titulo: "Aprobado", estados: ["aprobado"], cierre: { deEntrada: 0 } },
  { id: "rechazado", titulo: "Rechazado", estados: ["rechazado"], cierre: { deEntrada: 0 } },
];

export const tituloDe = (estado: EstadoProyecto) => TITULOS[estado];

/** Columna en que se ve un estado. */
export const columnaDe = (estado: EstadoProyecto) => COLUMNAS.find((c) => c.estados.includes(estado)) ?? COLUMNAS[0];

/** Estado con etapa, p. ej. "Estructuración, revisión humana", para quien no ve el tablero (el chat). */
export function estadoConEtapa(estado: EstadoProyecto): string {
  const columna = columnaDe(estado);
  return columna.estados.length > 1 ? `${columna.titulo}, ${TITULOS[estado].toLowerCase()}` : columna.titulo;
}

/**
 * Cambios de estado que una persona puede hacer a mano desde el tablero.
 * Evaluación y revisión humana las mueve el flujo de evaluación (Inngest y
 * la decisión de la persona): arrastrarlas se saltaría ese flujo. De
 * formulación a listo para radicar tampoco se arrastra: se declara desde la
 * etapa, que exige pasar los controles de radicación (`features/radicacion`).
 */
const TRANSICIONES_MANUALES: Partial<Record<EstadoProyecto, readonly EstadoProyecto[]>> = {
  ideacion: ["expediente"],
  expediente: ["ideacion"],
  listo: ["en_formulacion", "radicado"],
  radicado: ["listo", "aprobado", "rechazado"],
  aprobado: ["radicado"],
  rechazado: ["radicado"],
};

/**
 * De ideación a estructuración no se mueve sin más: hace falta la idea
 * aprobada y la clasificación normativa con la que se evalúa el expediente.
 * El tablero abre el asistente para completarla (`/proyectos/[id]/estructurar`)
 * y el servidor rechaza el cambio directo.
 */
export const pasaPorAsistente = (origen: EstadoProyecto, destino: EstadoProyecto) => origen === "ideacion" && destino === "expediente";

export const destinosManuales = (origen: EstadoProyecto) => TRANSICIONES_MANUALES[origen] ?? [];

export const puedeMover = (origen: EstadoProyecto, destino: EstadoProyecto) =>
  destinosManuales(origen).includes(destino);

/** Estado en que queda un proyecto que se suelta en la columna, o undefined si no se puede soltar ahí. */
export const destinoEnColumna = (origen: EstadoProyecto, columna: ColumnaTablero) =>
  columna.estados.includes(origen) ? undefined : columna.estados.find((e) => puedeMover(origen, e));

/** Quién mueve lo que no se arrastra. Se dice cuando alguien lo intenta, no antes. */
const COMO_AVANZA: Partial<Record<EstadoProyecto, string>> = {
  ideacion: "De Ideación solo pasa a Estructuración.",
  expediente: "Pasa a Formulación cuando Hugo evalúa el expediente y el equipo aprueba la evaluación.",
  en_evaluacion: "Hugo está evaluando el expediente. Al terminar, el proyecto espera la revisión del equipo.",
  en_revision: "Pasa a Formulación cuando el equipo aprueba la evaluación.",
  en_formulacion: "Pasa a Listo para radicar desde la carpeta Radicación del proyecto, con los controles en orden.",
};

/** Por qué un proyecto no se puede soltar en una columna, con lo que sí lo hace avanzar. */
export const motivoNoMover = (origen: EstadoProyecto, columna: ColumnaTablero) =>
  COMO_AVANZA[origen] ?? `De ${TITULOS[origen]} no se pasa directo a ${columna.titulo}.`;

/**
 * Estados que guarda el asistente del proyecto. Todo proyecto se crea en
 * ideación y recorre todas las etapas: si ya trae material, Hugo arma la idea
 * con él y la etapa se cruza rápido, pero no se salta. El mismo asistente lo
 * pasa a estructuración (`/proyectos/[id]/estructurar`) con la idea aprobada.
 */
export const ESTADOS_ASISTENTE = ["ideacion", "expediente"] as const satisfies readonly EstadoProyecto[];
export type EstadoAsistente = (typeof ESTADOS_ASISTENTE)[number];

/**
 * Qué pasa con la fecha de radicación al mover el proyecto: pasar de listo a
 * radicado la fija hoy, y devolverlo a listo la borra porque ya no está
 * radicado. Undefined: no se toca (p. ej. de aprobado de vuelta a radicado).
 */
export function radicacionAlMover(origen: EstadoProyecto, destino: EstadoProyecto, ahora = new Date()): Date | null | undefined {
  if (origen === "listo" && destino === "radicado") return ahora;
  if (destino === "listo") return null;
  return undefined;
}
