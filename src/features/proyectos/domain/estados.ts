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
  /** Columna final que arranca plegada para no quitar ancho. */
  plegable?: boolean;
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
  { id: "listo", titulo: "Listo para radicar", estados: ["listo"] },
  { id: "radicado", titulo: "Radicado", estados: ["radicado"] },
  { id: "aprobado", titulo: "Aprobado", estados: ["aprobado"] },
  { id: "rechazado", titulo: "Rechazado", estados: ["rechazado"], plegable: true },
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
 * De ideación a estructuración no se mueve sin más: falta la clasificación
 * normativa con la que se evalúa el expediente. El tablero abre el asistente
 * para completarla (`/proyectos/[id]/estructurar`) y el servidor rechaza el
 * cambio directo.
 */
export const pasaPorAsistente = (origen: EstadoProyecto, destino: EstadoProyecto) => origen === "ideacion" && destino === "expediente";

export const destinosManuales = (origen: EstadoProyecto) => TRANSICIONES_MANUALES[origen] ?? [];

export const puedeMover = (origen: EstadoProyecto, destino: EstadoProyecto) =>
  destinosManuales(origen).includes(destino);

/** Estado en que queda un proyecto que se suelta en la columna, o undefined si no se puede soltar ahí. */
export const destinoEnColumna = (origen: EstadoProyecto, columna: ColumnaTablero) =>
  columna.estados.includes(origen) ? undefined : columna.estados.find((e) => puedeMover(origen, e));

/** Estados en que se puede crear un proyecto, según la etapa en que ya va. */
export const ESTADOS_INICIALES = ["ideacion", "expediente", "en_formulacion"] as const satisfies readonly EstadoProyecto[];
export type EstadoInicial = (typeof ESTADOS_INICIALES)[number];

/** Cómo se presenta cada etapa de inicio en el asistente. */
export const ETAPAS_INICIALES: Record<EstadoInicial, { nombre: string; descripcion: string }> = {
  ideacion: {
    nombre: "Ideación",
    descripcion: "Se parte de cero: hay un problema o una necesidad y falta armar la idea y sus soportes",
  },
  expediente: {
    nombre: "Estructuración",
    descripcion: "Ya hay documentos del proyecto y Hugo revisa si cumplen los requisitos",
  },
  en_formulacion: {
    nombre: "Formulación",
    descripcion: "Los requisitos ya están cumplidos y falta el documento técnico y la MGA",
  },
};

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
