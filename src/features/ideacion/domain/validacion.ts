import type { ObservacionIdea, ValidacionIdea } from "@/db/schema";

/**
 * Veces que el ideador puede proponer la idea en una ideación: la primera y
 * una más con las observaciones del validador. Si tampoco pasa, la idea llega
 * a la persona con las observaciones a la vista.
 */
export const MAX_RONDAS = 2;

/** El código decide si pasa, no el modelo: pasa si no hay observaciones de severidad alta. */
export function dictamen(salida: { resumen: string; observaciones: ObservacionIdea[] }): ValidacionIdea {
  return { ...salida, pasa: !salida.observaciones.some((o) => o.severidad === "alta") };
}

/** Las observaciones como se las devuelve el validador al ideador. */
export function textoObservaciones(validacion: ValidacionIdea): string {
  const lineas = validacion.observaciones.map(
    (o) => `- [${o.severidad}] ${o.aspecto}: ${o.detalle} Qué cambiar: ${o.sugerencia}`,
  );
  return `${validacion.resumen}\n${lineas.join("\n")}`;
}
