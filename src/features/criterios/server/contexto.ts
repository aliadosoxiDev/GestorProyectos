import "server-only";
import type { LineaInversion } from "@/db/schema";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { criteriosDeProyecto } from "../data/criterios-de-proyecto";

/** Cómo leen los agentes los criterios aprobados de la línea. */
export function textoCriterios(linea: LineaInversion, contenido: string) {
  return `=== CRITERIOS DE LA LÍNEA: ${NOMBRES_LINEA_INVERSION[linea].toUpperCase()} ===
Lo que el equipo de Aliados Oxi aprendió de proyectos aprobados de esta línea y de las observaciones de los ministerios, y revisó. Tenlo en cuenta siempre, aunque la lista de chequeo no lo pida: si el proyecto no cumple un criterio, inclúyelo o avisa que falta. La normativa y el expediente mandan: si un criterio choca con ellos, sigue la normativa y dilo.

${contenido}`;
}

/**
 * Los criterios aprobados para la línea del proyecto, listos para el
 * contexto de un agente. Vacío si el proyecto no tiene línea o la línea no
 * tiene criterios. Las corridas los leen una vez al empezar.
 */
export async function criteriosParaProyecto(proyectoId: string): Promise<string> {
  const fila = await criteriosDeProyecto(proyectoId);
  return fila?.linea && fila.contenido ? textoCriterios(fila.linea, fila.contenido) : "";
}
