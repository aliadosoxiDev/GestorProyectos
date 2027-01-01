import type { ResultadoComprobacion, Veredicto } from "@/db/schema";
import { veredictoPorComprobaciones } from "@/features/evaluaciones/domain/comprobaciones";

/**
 * Si el veredicto guardado no es el que sale de sus respuestas. Pasa cuando
 * Hugo corrige en el chat el veredicto de un requisito con lista: las
 * respuestas quedan como estaban.
 */
export const seContradice = (r: { veredicto: Veredicto; comprobaciones: readonly ResultadoComprobacion[] }) =>
  r.comprobaciones.length > 0 && veredictoPorComprobaciones(r.comprobaciones) !== r.veredicto;
