import type { CategoriaBiblioteca } from "@/db/schema";

/** Qué lee Hugo para aprender criterios: un proyecto aprobado o las observaciones de un evaluador. */
export type FuenteCriterios = "proyecto" | "observaciones";

/**
 * Las observaciones de los ministerios van en su propia categoría de la
 * biblioteca. Lo demás de lo que se aprende (proyectos y ejemplos propios, y
 * proyectos aprobados de otras firmas) es un proyecto.
 */
export function fuenteDeDocumento(documento: { categoria?: CategoriaBiblioteca }): FuenteCriterios {
  return documento.categoria === "observaciones" ? "observaciones" : "proyecto";
}

/** Cómo cita Hugo el documento en cada viñeta: con el BPIN, si lo tiene, para ubicar el proyecto. */
export function citaDe(documento: { titulo: string; bpin?: string }, fuente: FuenteCriterios) {
  const bpin = documento.bpin ? `BPIN ${documento.bpin}, ` : "";
  return `${fuente === "observaciones" ? "observaciones, " : ""}${bpin}${documento.titulo}`;
}
