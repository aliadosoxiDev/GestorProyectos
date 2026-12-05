import type { EstadoProyecto } from "@/db/schema";

/**
 * Columnas del tablero, en el orden del ciclo de vida del proyecto. Primero se
 * validan los insumos (agente y luego una persona) y después se formula.
 * `plegable`: columna final que arranca plegada para no quitar ancho.
 */
export const COLUMNAS: readonly { estado: EstadoProyecto; titulo: string; plegable?: boolean }[] = [
  { estado: "borrador", titulo: "Borrador" },
  { estado: "en_evaluacion", titulo: "Evaluación" },
  { estado: "en_revision", titulo: "Revisión humana" },
  { estado: "en_formulacion", titulo: "En formulación" },
  { estado: "listo", titulo: "Listo para radicar" },
  { estado: "radicado", titulo: "Radicado" },
  { estado: "aprobado", titulo: "Aprobado" },
  { estado: "rechazado", titulo: "Rechazado", plegable: true },
];

/** Nombre visible de un estado, el mismo de su columna en el tablero. */
export const tituloDe = (estado: EstadoProyecto) => COLUMNAS.find((c) => c.estado === estado)?.titulo ?? estado;

/**
 * Cambios de estado que una persona puede hacer a mano desde el tablero.
 * De borrador a en formulación los mueve el flujo de evaluación (Inngest y
 * revisión humana): arrastrarlos se saltaría ese flujo, así que no aparecen.
 */
const TRANSICIONES_MANUALES: Partial<Record<EstadoProyecto, readonly EstadoProyecto[]>> = {
  en_formulacion: ["listo"],
  listo: ["en_formulacion", "radicado"],
  radicado: ["listo", "aprobado", "rechazado"],
  aprobado: ["radicado"],
  rechazado: ["radicado"],
};

export const destinosManuales = (origen: EstadoProyecto) => TRANSICIONES_MANUALES[origen] ?? [];

export const puedeMover = (origen: EstadoProyecto, destino: EstadoProyecto) =>
  destinosManuales(origen).includes(destino);

/** Columnas que solo cambia el flujo automático: nadie arrastra hacia ni desde ellas. */
export const esColumnaAutomatica = (estado: EstadoProyecto) =>
  destinosManuales(estado).length === 0 && !Object.values(TRANSICIONES_MANUALES).some((d) => d.includes(estado));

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
