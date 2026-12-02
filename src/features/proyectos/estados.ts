import type { EstadoProyecto } from "@/db/schema";

/** Columnas del tablero, en el orden del ciclo de vida del proyecto. */
export const COLUMNAS: readonly { estado: EstadoProyecto; titulo: string }[] = [
  { estado: "borrador", titulo: "Borrador" },
  { estado: "en_evaluacion", titulo: "En evaluación" },
  { estado: "en_revision", titulo: "En revisión" },
  { estado: "en_formulacion", titulo: "En formulación" },
  { estado: "listo", titulo: "Listo para radicar" },
  { estado: "radicado", titulo: "Radicado" },
  { estado: "aprobado", titulo: "Aprobado" },
  { estado: "rechazado", titulo: "Rechazado" },
];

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
